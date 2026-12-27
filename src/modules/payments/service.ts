import { ObjectId, type Filter } from "mongodb";
import { env } from "../../config/env.js";
import {
  initiateSslcommerzSession,
  validateSslcommerzTransaction,
} from "../../config/sslcommerz.js";
import { CHECKOUT_LOCK_MINUTES } from "../../shared/constants/index.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import {
  acquireListingCheckoutLock,
  consumeListingForVerifiedOrder,
  findCategoriesByIds,
  findListingById,
  findListingByIdForSession,
  findSellerVisibility,
  releaseListingCheckoutLock,
} from "../listings/repository.js";
import type { PaginationMeta } from "../../utils/response.js";
import { isPubliclyVisibleListing } from "../listings/service.js";
import { createNotification } from "../notifications/repository.js";
import { findUserIdsMatchingSearch } from "../orders/repository.js";
import { toPaymentDto } from "./dto.js";
import {
  findOrderByPaymentId,
  findOrderIdsMatchingNumberSearch,
  findPaymentById,
  findPaymentByTransactionId,
  findPayments,
  findTransactionListingsByIds,
  findTransactionOrdersByIds,
  findTransactionUsersByIds,
  insertOrder,
  insertPayment,
  markPaymentPaid,
  markPaymentTerminal,
} from "./repository.js";
import type {
  AdminTransactionDto,
  CheckoutInitiateResult,
  FinalizePaymentOutcome,
  OrderRecord,
  PaymentDocument,
  PaymentDto,
  PaymentRecord,
} from "./types.js";
import type {
  AdminTransactionsQuery,
  InitiateCheckoutInput,
  MyPaymentHistoryQuery,
  SslcommerzCancelInput,
  SslcommerzFailInput,
  SslcommerzIpnInput,
  SslcommerzSuccessInput,
} from "./validation.js";
import { parseGatewayAmount, verifyGatewayValidation } from "./verification.js";

const CHECKOUT_LOCK_MS = CHECKOUT_LOCK_MINUTES * 60 * 1000;

type CallbackVerification =
  | {
      ok: true;
      bankTranId: string | null;
      sanitized: Record<string, unknown>;
    }
  | {
      ok: false;
      reason: string;
    };

export function buildFrontendUrl(
  pathname: string,
  params: Record<string, string | null | undefined> = {}
): string {
  const url = new URL(pathname, env.FRONTEND_URL);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value.length > 0) {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

export function frontendSuccessUrl(orderId: string, transactionId: string): string {
  return buildFrontendUrl("/checkout/success", {
    orderId,
    transactionId,
  });
}

export function frontendFailUrl(
  params: Record<string, string | null | undefined> = {}
): string {
  return buildFrontendUrl("/checkout/fail", params);
}

export function frontendCancelUrl(
  params: Record<string, string | null | undefined> = {}
): string {
  return buildFrontendUrl("/checkout/cancel", params);
}

/**
 * Locks the listing for 15 minutes, creates the pending payment intent with an
 * authoritative DB BDT price, then starts the hosted SSLCommerz session.
 */
export async function initiateCheckout(
  user: AuthenticatedUser,
  input: InitiateCheckoutInput
): Promise<CheckoutInitiateResult> {
  const listing = await findListingById(input.listingId);
  if (!listing || listing.isDeleted) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const buyerObjectId = new ObjectId(user.id);
  if (listing.sellerId.equals(buyerObjectId)) {
    throw new ApiError(
      400,
      "You cannot purchase your own listing.",
      "CANNOT_BUY_OWN_LISTING"
    );
  }

  const [categoryRecords, sellerVisibility] = await Promise.all([
    findCategoriesByIds([listing.categoryId]),
    findSellerVisibility(listing.sellerId),
  ]);
  const category = categoryRecords[0] ?? null;

  // Apply the full BR-001 visibility rule (ignore status here so a sold or
  // paused listing gets the more specific 409 below).
  const baseVisible = isPubliclyVisibleListing(
    { ...listing, status: "active" },
    sellerVisibility,
    category
  );
  if (!baseVisible) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  if (listing.status === "sold" || listing.quantity < 1) {
    throw new ApiError(
      409,
      "This item is no longer available for purchase.",
      "LISTING_UNAVAILABLE"
    );
  }
  if (listing.status !== "active") {
    throw new ApiError(
      409,
      "This item is not available for purchase right now.",
      "LISTING_UNAVAILABLE"
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + CHECKOUT_LOCK_MS);
  const transactionId = `TXN-${new ObjectId().toHexString().toUpperCase()}`;

  const locked = await withOptionalTransaction(async (session) => {
    const acquired = await acquireListingCheckoutLock(
      listing._id,
      buyerObjectId,
      now,
      expiresAt,
      session
    );
    if (!acquired) return null;

    const payment: PaymentRecord = {
      _id: new ObjectId(),
      transactionId,
      orderId: null,
      listingId: acquired._id,
      buyerId: buyerObjectId,
      sellerId: acquired.sellerId,
      amount: acquired.price,
      currency: "BDT",
      method: "sslcommerz",
      status: "pending",
      shippingSnapshot: {
        recipientName: input.shippingAddress.recipientName,
        phone: input.shippingAddress.phone,
        address: input.shippingAddress.address,
        city: input.shippingAddress.city,
      },
      gatewayValId: null,
      gatewayBankTranId: null,
      gatewayResponse: null,
      refundRefId: null,
      refundedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await insertPayment(payment, session);
    return { listing: acquired, payment };
  });

  if (!locked) {
    const latest = await findListingById(input.listingId);
    if (
      !latest ||
      latest.isDeleted ||
      latest.status !== "active" ||
      latest.quantity < 1
    ) {
      throw new ApiError(
        409,
        "This item is no longer available for purchase.",
        "LISTING_UNAVAILABLE"
      );
    }
    throw new ApiError(
      409,
      "This item is currently reserved by another buyer. Please try again shortly.",
      "LISTING_RESERVED"
    );
  }

  const { listing: lockedListing, payment } = locked;

  let paymentUrl: string;
  try {
    const session = await initiateSslcommerzSession({
      total_amount: payment.amount,
      currency: payment.currency,
      tran_id: payment.transactionId,
      success_url: `${env.BACKEND_URL}/api/v1/payments/sslcommerz/success`,
      fail_url: `${env.BACKEND_URL}/api/v1/payments/sslcommerz/fail`,
      cancel_url: `${env.BACKEND_URL}/api/v1/payments/sslcommerz/cancel`,
      ipn_url: `${env.BACKEND_URL}/api/v1/payments/sslcommerz/ipn`,
      productcategory: "Marketplace",
      product_name: lockedListing.title.slice(0, 100),
      product_category: category?.name ?? "Marketplace",
      product_profile: "general",
      shipping_method: "NO",
      num_of_item: 1,
      cus_name: payment.shippingSnapshot.recipientName,
      cus_email: user.email,
      cus_add1: payment.shippingSnapshot.address,
      cus_city: payment.shippingSnapshot.city,
      cus_state: payment.shippingSnapshot.city,
      cus_country: "Bangladesh",
      cus_phone: payment.shippingSnapshot.phone,
      ship_name: payment.shippingSnapshot.recipientName,
      ship_add1: payment.shippingSnapshot.address,
      ship_city: payment.shippingSnapshot.city,
      ship_country: "Bangladesh",
    });
    paymentUrl = session.gatewayUrl;
  } catch (error) {
    try {
      await withOptionalTransaction(async (session) => {
        await markPaymentTerminal(payment._id, "failed", new Date(), session);
        await releaseListingCheckoutLock(
          lockedListing._id,
          buyerObjectId,
          session,
          new Date()
        );
      });
    } catch (cleanupError) {
      console.error(
        "[payments] Failed to release checkout lock after gateway error:",
        cleanupError instanceof Error ? cleanupError.message : "unknown error"
      );
    }
    throw error;
  }

  return {
    paymentUrl,
    transactionId: payment.transactionId,
    amount: payment.amount,
    currency: "BDT",
    expiresAt: expiresAt.toISOString(),
  };
}

async function verifyGatewayCallback(
  payment: PaymentRecord,
  input: SslcommerzSuccessInput
): Promise<CallbackVerification> {
  const callbackAmount = parseGatewayAmount(input.amount);
  if (callbackAmount === null || callbackAmount !== payment.amount) {
    return { ok: false, reason: "amount_mismatch" };
  }

  const validation = await validateSslcommerzTransaction(input.val_id);
  return verifyGatewayValidation(validation, {
    transactionId: payment.transactionId,
    amount: payment.amount,
    callbackAmount,
    valId: input.val_id,
  });
}

class FinalizationAbort extends Error {
  constructor(public readonly reason: "listing_unavailable") {
    super(reason);
  }
}

/**
 * Creates the confirmed/paid order, decrements stock, clears the lock and
 * notifies both parties in one transaction. Replays return the existing order.
 */
export async function finalizeVerifiedPayment(
  paymentId: ObjectId,
  gatewayValId: string,
  gatewayResponse: Record<string, unknown>,
  gatewayBankTranId: string | null
): Promise<FinalizePaymentOutcome> {
  try {
    return await withOptionalTransaction(
      async (session): Promise<FinalizePaymentOutcome> => {
        const payment = await findPaymentById(paymentId, session);
        if (!payment) return { ok: false, reason: "payment_not_found" };

        if (payment.status === "paid") {
          const existingOrder = await findOrderByPaymentId(payment._id, session);
          if (existingOrder) {
            return {
              ok: true,
              orderId: existingOrder._id.toHexString(),
              transactionId: payment.transactionId,
              alreadyProcessed: true,
            };
          }
          return { ok: false, reason: "payment_not_pending" };
        }

        if (payment.status !== "pending") {
          return { ok: false, reason: "payment_not_pending" };
        }

        const now = new Date();
        const orderId = new ObjectId();
        const listing = await findListingByIdForSession(
          payment.listingId.toHexString(),
          session
        );
        if (!listing) {
          return { ok: false, reason: "listing_unavailable" };
        }

        const categoryRecords = await findCategoriesByIds([listing.categoryId], session);
        const categoryName = categoryRecords[0]?.name ?? "Uncategorized";

        const order: OrderRecord = {
          _id: orderId,
          orderNumber: `BCH-${now.getUTCFullYear()}-${orderId.toHexString().slice(-8).toUpperCase()}`,
          paymentId: payment._id,
          buyerId: payment.buyerId,
          sellerId: payment.sellerId,
          listingId: payment.listingId,
          itemSnapshot: {
            title: listing.title,
            image: listing.images[0] ?? "",
            condition: listing.condition,
            unitPrice: payment.amount,
            quantity: 1,
            categoryName,
          },
          amount: payment.amount,
          commissionRate: env.PLATFORM_COMMISSION_RATE,
          commissionAmount:
            Math.round(payment.amount * env.PLATFORM_COMMISSION_RATE * 100) / 100,
          sellerPayoutAmount:
            Math.round(
              (payment.amount - payment.amount * env.PLATFORM_COMMISSION_RATE) * 100
            ) / 100,
          currency: "BDT",
          status: "confirmed",
          paymentStatus: "paid",
          escrowStatus: "held",
          sellerConfirmedDelivery: false,
          buyerConfirmedDelivery: false,
          shippingAddress: payment.shippingSnapshot,
          refundRequest: { status: "none" },
          createdAt: now,
          updatedAt: now,
        };

        const paidPayment = await markPaymentPaid(
          payment._id,
          {
            orderId: order._id,
            gatewayValId,
            gatewayBankTranId,
            gatewayResponse,
            updatedAt: now,
          },
          session
        );
        if (!paidPayment) {
          return { ok: false, reason: "payment_not_pending" };
        }

        const consumed = await consumeListingForVerifiedOrder(
          payment.listingId,
          payment.buyerId,
          now,
          session
        );
        if (!consumed) {
          // Abort so the `paid` transition and any stock change roll back.
          throw new FinalizationAbort("listing_unavailable");
        }

        await insertOrder(order, session);

        await createNotification(
          {
            recipientId: payment.buyerId,
            type: "payment_success",
            title: "Payment Successful",
            message: `Your payment of BDT ${payment.amount} for order ${order.orderNumber} was verified. Your order is confirmed and funds are held in escrow until delivery.`,
            entityType: "order",
            entityId: order._id,
          },
          session
        );

        await createNotification(
          {
            recipientId: payment.sellerId,
            type: "order_placed",
            title: "New Order Received",
            message: `Order ${order.orderNumber} for "${listing.title}" was placed and paid. Please prepare the item for delivery.`,
            entityType: "order",
            entityId: order._id,
          },
          session
        );

        return {
          ok: true,
          orderId: order._id.toHexString(),
          transactionId: payment.transactionId,
          alreadyProcessed: false,
        };
      }
    );
  } catch (error) {
    if (error instanceof FinalizationAbort) {
      return { ok: false, reason: error.reason };
    }
    throw error;
  }
}

/**
 * Handles the browser success redirect. Invalid/tampered callbacks never
 * create orders and never mutate the pending payment.
 */
export async function handlePaymentSuccessCallback(
  input: SslcommerzSuccessInput
): Promise<string> {
  const payment = await findPaymentByTransactionId(input.tran_id);
  if (!payment) {
    console.warn("[payments] Rejected success callback for an unknown transaction.");
    return frontendFailUrl({ reason: "unknown_transaction" });
  }

  if (payment.status === "paid") {
    const order = await findOrderByPaymentId(payment._id);
    if (order) {
      return frontendSuccessUrl(order._id.toHexString(), payment.transactionId);
    }
    console.error("[payments] Paid payment is missing its order record.");
    return frontendFailUrl({
      reason: "order_missing",
      transactionId: payment.transactionId,
    });
  }

  if (payment.status !== "pending") {
    return frontendFailUrl({
      reason: "payment_not_pending",
      transactionId: payment.transactionId,
      listingId: payment.listingId.toHexString(),
    });
  }

  let verification: CallbackVerification;
  try {
    verification = await verifyGatewayCallback(payment, input);
  } catch (error) {
    console.error(
      "[payments] Success callback verification unavailable:",
      error instanceof Error ? error.message : "unknown error"
    );
    return frontendFailUrl({
      reason: "verification_unavailable",
      transactionId: payment.transactionId,
    });
  }

  if (!verification.ok) {
    console.warn(
      `[payments] Rejected success callback (${verification.reason}) for transaction ${payment.transactionId}.`
    );
    return frontendFailUrl({
      reason: "verification_failed",
      transactionId: payment.transactionId,
      listingId: payment.listingId.toHexString(),
    });
  }

  try {
    const finalized = await finalizeVerifiedPayment(
      payment._id,
      input.val_id,
      verification.sanitized,
      verification.bankTranId
    );
    if (!finalized.ok) {
      return frontendFailUrl({
        reason: "payment_not_completed",
        transactionId: payment.transactionId,
        listingId: payment.listingId.toHexString(),
      });
    }
    return frontendSuccessUrl(finalized.orderId, payment.transactionId);
  } catch (error) {
    console.error(
      "[payments] Success callback processing failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return frontendFailUrl({
      reason: "processing_error",
      transactionId: payment.transactionId,
    });
  }
}

/**
 * Handles the server-to-server IPN webhook with the same validation and
 * idempotent order creation as the success callback. Invalid payloads/state
 * return 400 so the gateway does not treat them as accepted.
 */
export async function processPaymentIpn(input: SslcommerzIpnInput): Promise<void> {
  const payment = await findPaymentByTransactionId(input.tran_id);
  if (!payment) {
    throw new ApiError(400, "Invalid payment notification.", "PAYMENT_VERIFICATION_FAILED");
  }

  if (payment.status === "paid") {
    const order = await findOrderByPaymentId(payment._id);
    if (order) return;
    throw new ApiError(400, "Paid payment is missing its order.", "PAYMENT_VERIFICATION_FAILED");
  }

  if (payment.status !== "pending") {
    throw new ApiError(400, "Payment is not pending.", "PAYMENT_VERIFICATION_FAILED");
  }

  const verification = await verifyGatewayCallback(payment, input);
  if (!verification.ok) {
    console.warn(
      `[payments] Rejected IPN (${verification.reason}) for transaction ${payment.transactionId}.`
    );
    throw new ApiError(400, "Payment verification failed.", "PAYMENT_VERIFICATION_FAILED");
  }

  const finalized = await finalizeVerifiedPayment(
    payment._id,
    input.val_id,
    verification.sanitized,
    verification.bankTranId
  );
  if (!finalized.ok) {
    throw new ApiError(400, "Payment could not be finalized.", "PAYMENT_VERIFICATION_FAILED");
  }
}

/**
 * Processes gateway fail/cancel callbacks: marks a pending payment failed or
 * cancelled, releases only its own lock, and redirects to the frontend status
 * page. A paid payment is never downgraded.
 */
export async function handleGatewayAbort(
  input: SslcommerzFailInput | SslcommerzCancelInput,
  target: "failed" | "cancelled"
): Promise<string> {
  const payment = await findPaymentByTransactionId(input.tran_id);
  if (!payment) {
    throw new ApiError(404, "Unknown transaction.", "PAYMENT_NOT_FOUND");
  }

  if (payment.status === "paid") {
    const order = await findOrderByPaymentId(payment._id);
    if (order) {
      return frontendSuccessUrl(order._id.toHexString(), payment.transactionId);
    }
    return frontendFailUrl({
      reason: "order_missing",
      transactionId: payment.transactionId,
    });
  }

  if (payment.status === "pending") {
    const now = new Date();
    const updated = await withOptionalTransaction(async (session) => {
      const marked = await markPaymentTerminal(payment._id, target, now, session);
      if (!marked) return null;
      await releaseListingCheckoutLock(payment.listingId, payment.buyerId, session, now);
      return marked;
    });

    if (!updated) {
      const latest = await findPaymentByTransactionId(input.tran_id);
      if (latest && latest.status === "paid") {
        const order = await findOrderByPaymentId(latest._id);
        if (order) {
          return frontendSuccessUrl(order._id.toHexString(), latest.transactionId);
        }
      }
    }
  }

  const params = {
    reason: target === "failed" ? "payment_failed" : "payment_cancelled",
    transactionId: payment.transactionId,
    listingId: payment.listingId.toHexString(),
  };
  return target === "failed" ? frontendFailUrl(params) : frontendCancelUrl(params);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

export interface PaymentHistoryPage {
  items: PaymentDto[];
  meta: PaginationMeta;
}

export async function listMyPaymentHistory(
  user: AuthenticatedUser,
  query: MyPaymentHistoryQuery
): Promise<PaymentHistoryPage> {
  const callerId = new ObjectId(user.id);
  const filter: Filter<PaymentDocument> =
    query.role === "buyer" ? { buyerId: callerId } : { sellerId: callerId };
  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findPayments(filter, skip, query.limit);
  return {
    items: records.map(toPaymentDto),
    meta: buildMeta(query.page, query.limit, total),
  };
}

async function hydrateAdminTransactions(
  records: PaymentRecord[]
): Promise<AdminTransactionDto[]> {
  if (records.length === 0) return [];

  const userIds = new Map<string, ObjectId>();
  const listingIds = new Map<string, ObjectId>();
  const orderIds = new Map<string, ObjectId>();
  for (const record of records) {
    userIds.set(record.buyerId.toHexString(), record.buyerId);
    userIds.set(record.sellerId.toHexString(), record.sellerId);
    listingIds.set(record.listingId.toHexString(), record.listingId);
    if (record.orderId) {
      orderIds.set(record.orderId.toHexString(), record.orderId);
    }
  }

  const [users, listings, orders] = await Promise.all([
    findTransactionUsersByIds([...userIds.values()]),
    findTransactionListingsByIds([...listingIds.values()]),
    findTransactionOrdersByIds([...orderIds.values()]),
  ]);
  const userMap = new Map(users.map((user) => [user._id.toHexString(), user]));
  const listingMap = new Map(
    listings.map((listing) => [listing._id.toHexString(), listing])
  );
  const orderMap = new Map(
    orders.map((order) => [order._id.toHexString(), order])
  );

  return records.map((record) => {
    const buyerUser = userMap.get(record.buyerId.toHexString());
    const sellerUser = userMap.get(record.sellerId.toHexString());
    const order = record.orderId
      ? orderMap.get(record.orderId.toHexString())
      : undefined;
    return {
      ...toPaymentDto(record),
      orderNumber: order?.orderNumber ?? null,
      listingTitle: listingMap.get(record.listingId.toHexString())?.title ?? null,
      buyer: buyerUser
        ? {
            id: buyerUser._id.toHexString(),
            name: buyerUser.name,
            email: buyerUser.email,
          }
        : null,
      seller: sellerUser
        ? {
            id: sellerUser._id.toHexString(),
            name: sellerUser.name,
            email: sellerUser.email,
            businessName: sellerUser.businessName ?? null,
          }
        : null,
    };
  });
}

export interface AdminTransactionPage {
  items: AdminTransactionDto[];
  meta: PaginationMeta;
}

export async function listAdminTransactions(
  query: AdminTransactionsQuery
): Promise<AdminTransactionPage> {
  const filter: Filter<PaymentDocument> = {};
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    const createdAt: { $gte?: Date; $lte?: Date } = {};
    if (query.from) createdAt.$gte = query.from;
    if (query.to) createdAt.$lte = query.to;
    filter.createdAt = createdAt;
  }

  const search = query.search?.trim();
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    const or: Filter<PaymentDocument>[] = [
      { transactionId: { $regex: pattern } },
    ];
    if (/^[a-f0-9]{24}$/i.test(search)) {
      const objectId = new ObjectId(search);
      or.push({ _id: objectId }, { orderId: objectId });
    }
    const orderIds = await findOrderIdsMatchingNumberSearch(pattern);
    if (orderIds.length > 0) or.push({ orderId: { $in: orderIds } });
    const userIds = await findUserIdsMatchingSearch(pattern);
    if (userIds.length > 0) {
      or.push({ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } });
    }
    filter.$or = or;
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findPayments(filter, skip, query.limit);
  return {
    items: await hydrateAdminTransactions(records),
    meta: buildMeta(query.page, query.limit, total),
  };
}
