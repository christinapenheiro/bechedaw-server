import { type Filter, ObjectId } from "mongodb";
import { initiateSslcommerzRefund } from "../../config/sslcommerz.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import {
  createNotification,
  notifyAllAdmins,
} from "../notifications/repository.js";
import { toPaymentDto } from "../payments/dto.js";
import {
  findPaymentById,
  findPaymentsByIds,
  markPaymentRefunded,
} from "../payments/repository.js";
import type {
  OrderAdminOverride,
  OrderDocument,
  OrderRecord,
  OrderRefundRequest,
  PaymentRecord,
} from "../payments/types.js";
import {
  aggregateSellerSales,
  findOrderById,
  findOrders,
  findOrderPartiesByIds,
  findUserIdsMatchingSearch,
  updateOrder,
} from "./repository.js";
import {
  computeDeliveryTransition,
  type DeliveryParty,
} from "./transitions.js";
import type {
  AdminRefundDecisionResult,
  OrderAdminOverrideDto,
  OrderBuyerDto,
  OrderDto,
  OrderListPage,
  OrderRefundRequestDto,
  OrderSellerDto,
} from "./types.js";
import type {
  AdminOrderListQuery,
  AdminOrderOverrideInput,
  AdminRefundDecisionInput,
  MyOrdersQuery,
  RefundRequestInput,
  ShipOrderInput,
} from "./validation.js";

const REFUND_LOCK_MESSAGES = {
  inProgress: "A refund is already being processed for this order. Please wait.",
} as const;

/** Serializes refund/override work per order inside one server process. */
const refundLocks = new Set<string>();

async function withRefundLock<T>(orderId: string, work: () => Promise<T>): Promise<T> {
  if (refundLocks.has(orderId)) {
    throw new ApiError(409, REFUND_LOCK_MESSAGES.inProgress, "REFUND_IN_PROGRESS");
  }
  refundLocks.add(orderId);
  try {
    return await work();
  } finally {
    refundLocks.delete(orderId);
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

function toRefundRequestDto(
  request: OrderRefundRequest | null | undefined
): OrderRefundRequestDto {
  return {
    status: request?.status ?? "none",
    reason: request?.reason ?? null,
    requestedAt: request?.requestedAt ?? null,
    resolvedBy: request?.resolvedBy ? request.resolvedBy.toHexString() : null,
    resolvedAt: request?.resolvedAt ?? null,
    adminNote: request?.adminNote ?? null,
  };
}

function toAdminOverrideDto(
  override: OrderAdminOverride | null | undefined
): OrderAdminOverrideDto | null {
  if (!override) return null;
  return {
    action: override.action,
    adminId: override.adminId.toHexString(),
    reason: override.reason,
    overriddenAt: override.overriddenAt,
  };
}

function buildOrderDto(
  record: OrderRecord,
  relations: {
    buyer: OrderBuyerDto | null;
    seller: OrderSellerDto | null;
    payment: PaymentRecord | null;
  }
): OrderDto {
  return {
    id: record._id.toHexString(),
    orderNumber: record.orderNumber,
    paymentId: record.paymentId.toHexString(),
    buyerId: record.buyerId.toHexString(),
    sellerId: record.sellerId.toHexString(),
    listingId: record.listingId.toHexString(),
    itemSnapshot: record.itemSnapshot,
    amount: record.amount,
    commissionRate: record.commissionRate,
    commissionAmount: record.commissionAmount,
    sellerPayoutAmount: record.sellerPayoutAmount,
    currency: "BDT",
    status: record.status,
    paymentStatus: record.paymentStatus,
    escrowStatus: record.escrowStatus,
    escrowReleasedAt: record.escrowReleasedAt ?? null,
    sellerConfirmedDelivery: Boolean(record.sellerConfirmedDelivery),
    sellerDeliveredAt: record.sellerDeliveredAt ?? null,
    buyerConfirmedDelivery: Boolean(record.buyerConfirmedDelivery),
    buyerDeliveredAt: record.buyerDeliveredAt ?? null,
    shippingAddress: record.shippingAddress,
    courierName: record.courierName ?? null,
    trackingNumber: record.trackingNumber ?? null,
    refundRequest: toRefundRequestDto(record.refundRequest),
    adminOverride: toAdminOverrideDto(record.adminOverride),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    buyer: relations.buyer,
    seller: relations.seller,
    payment: relations.payment ? toPaymentDto(relations.payment) : null,
  };
}

async function hydrateOrders(records: OrderRecord[]): Promise<OrderDto[]> {
  if (records.length === 0) return [];

  const partyIds = new Map<string, ObjectId>();
  const paymentIds = new Map<string, ObjectId>();
  for (const record of records) {
    partyIds.set(record.buyerId.toHexString(), record.buyerId);
    partyIds.set(record.sellerId.toHexString(), record.sellerId);
    paymentIds.set(record.paymentId.toHexString(), record.paymentId);
  }

  const [parties, payments] = await Promise.all([
    findOrderPartiesByIds([...partyIds.values()]),
    findPaymentsByIds([...paymentIds.values()]),
  ]);
  const partyMap = new Map(parties.map((party) => [party._id.toHexString(), party]));
  const paymentMap = new Map(
    payments.map((payment) => [payment._id.toHexString(), payment])
  );

  return records.map((record) => {
    const buyerRecord = partyMap.get(record.buyerId.toHexString());
    const sellerRecord = partyMap.get(record.sellerId.toHexString());
    const buyer: OrderBuyerDto | null = buyerRecord
      ? { id: buyerRecord._id.toHexString(), name: buyerRecord.name }
      : null;
    const seller: OrderSellerDto | null = sellerRecord
      ? {
          id: sellerRecord._id.toHexString(),
          name: sellerRecord.name,
          businessName: sellerRecord.businessName ?? null,
          ratingAverage: sellerRecord.ratingAverage ?? 0,
          ratingCount: sellerRecord.ratingCount ?? 0,
        }
      : null;
    const payment = paymentMap.get(record.paymentId.toHexString()) ?? null;
    return buildOrderDto(record, { buyer, seller, payment });
  });
}

async function hydrateOrder(record: OrderRecord): Promise<OrderDto> {
  const [dto] = await hydrateOrders([record]);
  if (!dto) {
    throw new ApiError(500, "Could not load the order.", "ORDER_HYDRATION_FAILED");
  }
  return dto;
}

function newObjectId(value: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new ApiError(400, "Invalid identifier.", "INVALID_ID");
  }
  return new ObjectId(value);
}

export async function listMyPurchases(
  user: AuthenticatedUser,
  query: MyOrdersQuery
): Promise<OrderListPage> {
  const filter: Filter<OrderDocument> = { buyerId: new ObjectId(user.id) };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findOrders(filter, skip, query.limit);
  return {
    items: await hydrateOrders(records),
    meta: buildMeta(query.page, query.limit, total),
  };
}

export async function listMySales(
  user: AuthenticatedUser,
  query: MyOrdersQuery
): Promise<OrderListPage> {
  const filter: Filter<OrderDocument> = { sellerId: new ObjectId(user.id) };
  if (query.status) filter.status = query.status;
  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findOrders(filter, skip, query.limit);
  return {
    items: await hydrateOrders(records),
    meta: buildMeta(query.page, query.limit, total),
  };
}

export async function getOrderDetail(
  user: AuthenticatedUser,
  orderId: string
): Promise<OrderDto> {
  const order = await findOrderById(newObjectId(orderId));
  if (!order) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }
  const userObjectId = new ObjectId(user.id);
  const isParty =
    order.buyerId.equals(userObjectId) || order.sellerId.equals(userObjectId);
  if (user.role !== "admin" && !isParty) {
    throw new ApiError(
      403,
      "You do not have permission to view this order.",
      "FORBIDDEN"
    );
  }
  return hydrateOrder(order);
}

export async function shipOrder(
  seller: AuthenticatedUser,
  orderId: string,
  input: ShipOrderInput
): Promise<OrderDto> {
  const sellerId = newObjectId(seller.id);
  const id = newObjectId(orderId);
  const existing = await findOrderById(id);
  if (!existing) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }
  if (!existing.sellerId.equals(sellerId)) {
    throw new ApiError(
      403,
      "Only the seller of this order can mark it as shipped.",
      "FORBIDDEN"
    );
  }
  if (existing.status !== "confirmed") {
    throw new ApiError(
      409,
      existing.status === "shipped"
        ? "This order has already been marked as shipped."
        : "Only confirmed orders can be marked as shipped.",
      "ORDER_NOT_SHIPPABLE"
    );
  }

  const now = new Date();
  const courierName = input.courierName?.trim() || null;
  const trackingNumber = input.trackingNumber?.trim() || null;

  const updated = await withOptionalTransaction(async (session) => {
    const next = await updateOrder(
      { _id: id, sellerId, status: "confirmed" },
      {
        $set: {
          status: "shipped",
          courierName,
          trackingNumber,
          updatedAt: now,
        },
      },
      session
    );
    if (!next) {
      throw new ApiError(
        409,
        "The order state changed before it could be marked as shipped.",
        "ORDER_STATE_CHANGED"
      );
    }

    const shippingDetails = [
      courierName ? `Courier: ${courierName}.` : null,
      trackingNumber ? `Tracking: ${trackingNumber}.` : null,
    ]
      .filter(Boolean)
      .join(" ");

    await createNotification(
      {
        recipientId: next.buyerId,
        type: "order_shipped",
        title: "Order Shipped",
        message: `Your order ${next.orderNumber} has been marked as shipped.${
          shippingDetails ? ` ${shippingDetails}` : ""
        } Please confirm receipt once it arrives.`,
        entityType: "order",
        entityId: next._id,
      },
      session
    );

    return next;
  });

  return hydrateOrder(updated);
}

async function confirmDelivery(
  user: AuthenticatedUser,
  orderId: string,
  party: DeliveryParty
): Promise<OrderDto> {
  const id = newObjectId(orderId);
  const existing = await findOrderById(id);
  if (!existing) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }

  const userObjectId = new ObjectId(user.id);
  const ownerId = party === "seller" ? existing.sellerId : existing.buyerId;
  if (!ownerId.equals(userObjectId)) {
    throw new ApiError(
      403,
      party === "seller"
        ? "Only the seller of this order can confirm seller delivery."
        : "Only the buyer of this order can confirm receipt.",
      "FORBIDDEN"
    );
  }

  const outcome = await withOptionalTransaction(async (session) => {
    const current = await findOrderById(id, session);
    if (!current) {
      throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
    }
    if (current.refundRequest?.status === "pending") {
      throw new ApiError(
        409,
        "A refund request is pending for this order. Please wait for the admin decision before confirming delivery.",
        "REFUND_REQUEST_PENDING"
      );
    }

    const now = new Date();
    const transition = computeDeliveryTransition(current, party, now);
    if (!transition.ok) {
      throw new ApiError(
        409,
        transition.reason === "already_completed"
          ? "This order is already completed."
          : "This order can no longer be updated.",
        "ORDER_INVALID_STATE"
      );
    }
    if (transition.idempotent) {
      return { order: current, changed: false };
    }

    const flagField =
      party === "seller" ? "sellerConfirmedDelivery" : "buyerConfirmedDelivery";
    const next = await updateOrder(
      {
        _id: current._id,
        status: { $in: ["confirmed", "shipped", "delivered"] },
        [flagField]: { $ne: true },
      },
      { $set: transition.next },
      session
    );
    if (!next) {
      throw new ApiError(
        409,
        "The order state changed. Please refresh and try again.",
        "ORDER_STATE_CHANGED"
      );
    }

    if (transition.completed) {
      await createNotification(
        {
          recipientId: next.buyerId,
          type: "order_completed",
          title: "Order Completed",
          message: `Order ${next.orderNumber} is complete! Both delivery confirmations are recorded and the escrow funds have been released to the seller.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
      await createNotification(
        {
          recipientId: next.sellerId,
          type: "order_completed",
          title: "Order Completed",
          message: `Order ${next.orderNumber} is complete! Both sides confirmed delivery and your escrow funds have been released.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
    } else if (party === "seller") {
      await createNotification(
        {
          recipientId: next.buyerId,
          type: "delivery_confirmed",
          title: "Seller Marked Order Delivered",
          message: `Order ${next.orderNumber} was marked as shipped and delivered by the seller. Please confirm receipt to complete the order and release escrow.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
    } else {
      await createNotification(
        {
          recipientId: next.sellerId,
          type: "delivery_confirmed",
          title: "Buyer Confirmed Delivery",
          message: `The buyer confirmed receipt for order ${next.orderNumber}. Please confirm delivery from your side to complete the order and release escrow.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
    }

    return { order: next, changed: true };
  });

  return hydrateOrder(outcome.order);
}

export async function confirmSellerDelivery(
  seller: AuthenticatedUser,
  orderId: string
): Promise<OrderDto> {
  return confirmDelivery(seller, orderId, "seller");
}

export async function confirmBuyerDelivery(
  buyer: AuthenticatedUser,
  orderId: string
): Promise<OrderDto> {
  return confirmDelivery(buyer, orderId, "buyer");
}

export async function requestOrderRefund(
  buyer: AuthenticatedUser,
  orderId: string,
  input: RefundRequestInput
): Promise<OrderDto> {
  const id = newObjectId(orderId);
  const buyerId = newObjectId(buyer.id);
  const existing = await findOrderById(id);
  if (!existing) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }
  if (!existing.buyerId.equals(buyerId)) {
    throw new ApiError(
      403,
      "Only the buyer of this order can request a refund.",
      "FORBIDDEN"
    );
  }
  if (!["confirmed", "shipped", "delivered"].includes(existing.status)) {
    throw new ApiError(
      409,
      existing.status === "completed"
        ? "Completed orders cannot be refunded."
        : "This order is not eligible for a refund request.",
      "ORDER_NOT_REFUNDABLE"
    );
  }
  if (existing.paymentStatus === "refunded" || existing.refundRequest?.status === "pending") {
    throw new ApiError(
      409,
      existing.refundRequest?.status === "pending"
        ? "A refund request is already pending for this order."
        : "This order has already been refunded.",
      "REFUND_REQUEST_PENDING"
    );
  }

  const now = new Date();
  const reason = input.reason.trim();
  const refundRequest: OrderRefundRequest = {
    status: "pending",
    reason,
    requestedAt: now,
  };

  const updated = await withOptionalTransaction(async (session) => {
    const next = await updateOrder(
      {
        _id: id,
        buyerId,
        paymentStatus: "paid",
        status: { $in: ["confirmed", "shipped", "delivered"] },
        "refundRequest.status": { $ne: "pending" },
      },
      {
        $set: {
          refundRequest,
          updatedAt: now,
        },
      },
      session
    );
    if (!next) {
      throw new ApiError(
        409,
        "A refund request is already pending or the order state changed.",
        "REFUND_REQUEST_STATE_CHANGED"
      );
    }

    await notifyAllAdmins(
      {
        type: "refund_update",
        title: "New Refund Request",
        message: `The buyer requested a refund for order ${next.orderNumber}. Reason: ${reason}`,
        entityType: "order",
        entityId: next._id,
      },
      session
    );

    return next;
  });

  return hydrateOrder(updated);
}

/**
 * Admin user detail helper: latest orders placed by a buyer.
 */
export async function listBuyerOrdersForAdmin(
  buyerId: string,
  limit = 20
): Promise<OrderDto[]> {
  const { records } = await findOrders(
    { buyerId: newObjectId(buyerId) },
    0,
    limit
  );
  return hydrateOrders(records);
}

export interface SellerSalesSummary {
  totalOrders: number;
  completedOrders: number;
  activeOrders: number;
  refundedOrders: number;
  cancelledOrders: number;
  paidAmount: number;
  completedPayoutAmount: number;
  escrowHeldAmount: number;
  refundedAmount: number;
  recentOrders: OrderDto[];
}

/**
 * Admin seller overview helper: aggregate sales metrics plus recent orders.
 */
export async function getSellerSalesSummary(
  sellerId: string,
  recentLimit = 10
): Promise<SellerSalesSummary> {
  const sellerObjectId = newObjectId(sellerId);
  const [aggregate, { records }] = await Promise.all([
    aggregateSellerSales(sellerObjectId),
    findOrders({ sellerId: sellerObjectId }, 0, recentLimit),
  ]);
  return {
    ...aggregate,
    recentOrders: await hydrateOrders(records),
  };
}

export async function listAdminOrders(
  query: AdminOrderListQuery
): Promise<OrderListPage> {
  const filter: Filter<OrderDocument> = {};
  const search = query.search?.trim();

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    const or: Filter<OrderDocument>[] = [
      { orderNumber: { $regex: pattern } },
    ];
    if (/^[a-f0-9]{24}$/i.test(search)) {
      or.push({ _id: new ObjectId(search) });
    }
    const userIds = await findUserIdsMatchingSearch(pattern);
    if (userIds.length > 0) {
      or.push({ buyerId: { $in: userIds } }, { sellerId: { $in: userIds } });
    }
    filter.$or = or;
  }

  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus as OrderDocument["paymentStatus"];
  if (query.escrowStatus) filter.escrowStatus = query.escrowStatus;
  if (query.from || query.to) {
    const createdAt: { $gte?: Date; $lte?: Date } = {};
    if (query.from) createdAt.$gte = query.from;
    if (query.to) createdAt.$lte = query.to;
    filter.createdAt = createdAt;
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findOrders(filter, skip, query.limit);
  return {
    items: await hydrateOrders(records),
    meta: buildMeta(query.page, query.limit, total),
  };
}

function assertGatewayRefundable(
  order: OrderRecord,
  payment: PaymentRecord | null
): asserts payment is PaymentRecord {
  if (!payment) {
    throw new ApiError(
      409,
      "The payment record for this order is missing.",
      "PAYMENT_NOT_REFUNDABLE"
    );
  }
  if (
    order.paymentStatus !== "paid" ||
    order.escrowStatus !== "held" ||
    !["confirmed", "shipped", "delivered"].includes(order.status) ||
    payment.status !== "paid"
  ) {
    throw new ApiError(
      409,
      "This order has already been refunded or is not eligible for a refund.",
      "REFUND_ALREADY_PROCESSED"
    );
  }
  if (!payment.gatewayBankTranId) {
    throw new ApiError(
      409,
      "The original payment reference required for an automatic refund is missing.",
      "REFUND_REFERENCE_MISSING"
    );
  }
}

async function executeGatewayRefund(
  order: OrderRecord,
  payment: PaymentRecord,
  remarks: string
): Promise<{ refundRefId: string }> {
  assertGatewayRefundable(order, payment);
  return initiateSslcommerzRefund({
    bankTranId: payment.gatewayBankTranId as string,
    refundAmount: payment.amount,
    refundRemarks: remarks.trim() || `Refund for order ${order.orderNumber}`,
    referenceId: order.orderNumber,
  });
}

async function notifyRefundCompleted(
  order: OrderRecord,
  session: Parameters<typeof createNotification>[1]
): Promise<void> {
  await createNotification(
    {
      recipientId: order.buyerId,
      type: "refund_update",
      title: "Refund Approved",
      message: `Your refund request for order ${order.orderNumber} was approved. BDT ${order.amount} will be returned through the original payment method.`,
      entityType: "order",
      entityId: order._id,
    },
    session
  );
  await createNotification(
    {
      recipientId: order.sellerId,
      type: "refund_update",
      title: "Order Refunded",
      message: `Order ${order.orderNumber} was refunded to the buyer. Escrow funds are no longer held for this order.`,
      entityType: "order",
      entityId: order._id,
    },
    session
  );
}

async function decideRefundUnlocked(
  admin: AuthenticatedUser,
  orderId: string,
  input: AdminRefundDecisionInput
): Promise<AdminRefundDecisionResult> {
  const id = newObjectId(orderId);
  const adminId = newObjectId(admin.id);
  const order = await findOrderById(id);
  if (!order) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }
  if (order.refundRequest?.status !== "pending") {
    throw new ApiError(
      409,
      "This order does not have a pending refund request.",
      "NO_PENDING_REFUND_REQUEST"
    );
  }

  const adminNote = input.adminNote?.trim() || undefined;

  if (input.decision === "rejected") {
    const now = new Date();
    const refundRequest: OrderRefundRequest = {
      status: "rejected",
      reason: order.refundRequest.reason ?? "",
      requestedAt: order.refundRequest.requestedAt ?? order.createdAt,
      resolvedBy: adminId,
      resolvedAt: now,
      ...(adminNote ? { adminNote } : {}),
    };

    const updated = await withOptionalTransaction(async (session) => {
      const next = await updateOrder(
        { _id: id, "refundRequest.status": "pending" },
        { $set: { refundRequest, updatedAt: now } },
        session
      );
      if (!next) {
        throw new ApiError(
          409,
          "This refund request is no longer pending.",
          "REFUND_STATE_CHANGED"
        );
      }
      await createNotification(
        {
          recipientId: next.buyerId,
          type: "refund_update",
          title: "Refund Request Rejected",
          message: `Your refund request for order ${next.orderNumber} was rejected.${
            adminNote ? ` Admin note: ${adminNote}` : ""
          }`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
      return next;
    });

    const payment = await findPaymentById(updated.paymentId);
    return {
      order: await hydrateOrder(updated),
      payment: payment ? toPaymentDto(payment) : null,
    };
  }

  const payment = await findPaymentById(order.paymentId);
  assertGatewayRefundable(order, payment);
  const gatewayRefund = await executeGatewayRefund(
    order,
    payment,
    adminNote ?? `Refund approved for order ${order.orderNumber}`
  );
  const resolvedAt = new Date();

  const finalized = await withOptionalTransaction(async (session) => {
    const refundRequest: OrderRefundRequest = {
      status: "approved",
      reason: order.refundRequest?.reason ?? "",
      requestedAt: order.refundRequest?.requestedAt ?? order.createdAt,
      resolvedBy: adminId,
      resolvedAt,
      ...(adminNote ? { adminNote } : {}),
    };
    const nextOrder = await updateOrder(
      {
        _id: id,
        paymentStatus: "paid",
        escrowStatus: "held",
        status: { $in: ["confirmed", "shipped", "delivered"] },
        "refundRequest.status": "pending",
      },
      {
        $set: {
          status: "refunded",
          paymentStatus: "refunded",
          escrowStatus: "refunded",
          refundRequest,
          updatedAt: resolvedAt,
        },
      },
      session
    );
    if (!nextOrder) {
      throw new ApiError(
        409,
        "The order state changed while the refund was being processed.",
        "REFUND_STATE_CHANGED"
      );
    }

    const nextPayment = await markPaymentRefunded(
      nextOrder.paymentId,
      { refundRefId: gatewayRefund.refundRefId, refundedAt: resolvedAt, updatedAt: resolvedAt },
      session
    );
    if (!nextPayment) {
      throw new ApiError(
        409,
        "This payment has already been refunded or is not eligible.",
        "REFUND_ALREADY_PROCESSED"
      );
    }

    await notifyRefundCompleted(nextOrder, session);
    return { order: nextOrder, payment: nextPayment };
  });

  return {
    order: await hydrateOrder(finalized.order),
    payment: toPaymentDto(finalized.payment),
  };
}

export async function decideRefund(
  admin: AuthenticatedUser,
  orderId: string,
  input: AdminRefundDecisionInput
): Promise<AdminRefundDecisionResult> {
  const key = ObjectId.isValid(orderId)
    ? new ObjectId(orderId).toHexString()
    : orderId;
  return withRefundLock(key, () => decideRefundUnlocked(admin, orderId, input));
}

async function overrideOrderUnlocked(
  admin: AuthenticatedUser,
  orderId: string,
  input: AdminOrderOverrideInput
): Promise<OrderDto> {
  const id = newObjectId(orderId);
  const adminId = newObjectId(admin.id);
  const order = await findOrderById(id);
  if (!order) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }

  const singlePartyDelivered =
    order.sellerConfirmedDelivery !== order.buyerConfirmedDelivery;
  if (
    order.status !== "delivered" ||
    !singlePartyDelivered ||
    order.paymentStatus !== "paid"
  ) {
    throw new ApiError(
      409,
      "Only single-party delivered orders with held payment can be manually overridden.",
      "ORDER_NOT_OVERRIDABLE"
    );
  }

  const reason = input.reason.trim();
  const now = new Date();
  const override: OrderAdminOverride = {
    action: input.action,
    adminId,
    reason,
    overriddenAt: now,
  };

  if (input.action === "complete") {
    if (order.refundRequest?.status === "pending") {
      throw new ApiError(
        409,
        "This order has a pending refund request. Approve or reject the refund request before completing the order.",
        "PENDING_REFUND_REQUEST"
      );
    }
    const updated = await withOptionalTransaction(async (session) => {
      const next = await updateOrder(
        {
          _id: id,
          status: "delivered",
          paymentStatus: "paid",
        },
        {
          $set: {
            status: "completed",
            escrowStatus: "released",
            escrowReleasedAt: now,
            adminOverride: override,
            updatedAt: now,
          },
        },
        session
      );
      if (!next) {
        throw new ApiError(
          409,
          "The order state changed before the override could be applied.",
          "ORDER_STATE_CHANGED"
        );
      }

      await createNotification(
        {
          recipientId: next.buyerId,
          type: "order_completed",
          title: "Order Completed by Admin",
          message: `An administrator completed order ${next.orderNumber} after reviewing the stalled delivery. Escrow funds have been released to the seller.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
      await createNotification(
        {
          recipientId: next.sellerId,
          type: "order_completed",
          title: "Order Completed by Admin",
          message: `An administrator completed order ${next.orderNumber} after reviewing the stalled delivery. Your escrow funds have been released.`,
          entityType: "order",
          entityId: next._id,
        },
        session
      );
      return next;
    });

    return hydrateOrder(updated);
  }

  const payment = await findPaymentById(order.paymentId);
  assertGatewayRefundable(order, payment);
  const gatewayRefund = await executeGatewayRefund(
    order,
    payment,
    reason
  );
  const resolvedAt = new Date();

  const finalized = await withOptionalTransaction(async (session) => {
    const $set: Partial<OrderDocument> = {
      status: "refunded",
      paymentStatus: "refunded",
      escrowStatus: "refunded",
      adminOverride: override,
      updatedAt: resolvedAt,
    };
    if (order.refundRequest?.status === "pending") {
      $set.refundRequest = {
        status: "approved",
        reason: order.refundRequest.reason ?? "",
        requestedAt: order.refundRequest.requestedAt ?? order.createdAt,
        resolvedBy: adminId,
        resolvedAt,
        adminNote: reason,
      };
    }

    const nextOrder = await updateOrder(
      {
        _id: id,
        status: "delivered",
        paymentStatus: "paid",
        escrowStatus: "held",
      },
      { $set },
      session
    );
    if (!nextOrder) {
      throw new ApiError(
        409,
        "The order state changed while the refund was being processed.",
        "ORDER_STATE_CHANGED"
      );
    }

    const nextPayment = await markPaymentRefunded(
      nextOrder.paymentId,
      { refundRefId: gatewayRefund.refundRefId, refundedAt: resolvedAt, updatedAt: resolvedAt },
      session
    );
    if (!nextPayment) {
      throw new ApiError(
        409,
        "This payment has already been refunded or is not eligible.",
        "REFUND_ALREADY_PROCESSED"
      );
    }

    await notifyRefundCompleted(nextOrder, session);
    return nextOrder;
  });

  return hydrateOrder(finalized);
}

export async function adminOverrideOrder(
  admin: AuthenticatedUser,
  orderId: string,
  input: AdminOrderOverrideInput
): Promise<OrderDto> {
  const key = ObjectId.isValid(orderId)
    ? new ObjectId(orderId).toHexString()
    : orderId;
  return withRefundLock(key, () => overrideOrderUnlocked(admin, orderId, input));
}
