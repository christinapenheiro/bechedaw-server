import type { ClientSession, Filter, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type {
  OrderDocument,
  OrderRecord,
  PaymentDocument,
  PaymentRecord,
} from "./types.js";

function paymentsCollection() {
  return getDb().collection<PaymentDocument>(COLLECTIONS.PAYMENTS);
}

function ordersCollection() {
  return getDb().collection<OrderDocument>(COLLECTIONS.ORDERS);
}

export async function findPaymentByTransactionId(
  transactionId: string,
  session?: ClientSession
): Promise<PaymentRecord | null> {
  return paymentsCollection().findOne(
    { transactionId },
    session ? { session } : undefined
  );
}

export async function findPaymentById(
  paymentId: ObjectId,
  session?: ClientSession
): Promise<PaymentRecord | null> {
  return paymentsCollection().findOne(
    { _id: paymentId },
    session ? { session } : undefined
  );
}

export async function findPaymentsByIds(
  ids: ObjectId[],
  session?: ClientSession
): Promise<PaymentRecord[]> {
  if (ids.length === 0) return [];
  return paymentsCollection()
    .find(
      { _id: { $in: ids } },
      session ? { session } : undefined
    )
    .toArray();
}

export async function insertPayment(
  record: PaymentRecord,
  session?: ClientSession
): Promise<PaymentRecord> {
  await paymentsCollection().insertOne(record, session ? { session } : undefined);
  return record;
}

export interface PaymentPaidPatch {
  orderId: ObjectId;
  gatewayValId: string;
  gatewayBankTranId: string | null;
  gatewayResponse: Record<string, unknown>;
  updatedAt: Date;
}

/**
 * Conditional transition `pending -> paid`; returns null when another
 * callback already finalized the payment.
 */
export async function markPaymentPaid(
  paymentId: ObjectId,
  patch: PaymentPaidPatch,
  session?: ClientSession
): Promise<PaymentRecord | null> {
  return paymentsCollection().findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { $set: { status: "paid", ...patch } },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

/**
 * Conditional transition `pending -> failed|cancelled`, never downgrades a
 * payment that was already verified as paid/refunded.
 */
export async function markPaymentTerminal(
  paymentId: ObjectId,
  status: "failed" | "cancelled",
  updatedAt: Date,
  session?: ClientSession
): Promise<PaymentRecord | null> {
  return paymentsCollection().findOneAndUpdate(
    { _id: paymentId, status: "pending" },
    { $set: { status, updatedAt } },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

export interface PaymentRefundedPatch {
  refundRefId: string;
  refundedAt: Date;
  updatedAt: Date;
}

/**
 * Conditional transition `paid -> refunded`. Only called after the
 * SSLCommerz Refund API has verified success, and never downgrades/duplicates
 * an already refunded payment.
 */
export async function markPaymentRefunded(
  paymentId: ObjectId,
  patch: PaymentRefundedPatch,
  session?: ClientSession
): Promise<PaymentRecord | null> {
  return paymentsCollection().findOneAndUpdate(
    { _id: paymentId, status: "paid" },
    { $set: { status: "refunded", ...patch } },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

export async function insertOrder(
  record: OrderRecord,
  session?: ClientSession
): Promise<OrderRecord> {
  await ordersCollection().insertOne(record, session ? { session } : undefined);
  return record;
}

export async function findOrderByPaymentId(
  paymentId: ObjectId,
  session?: ClientSession
): Promise<OrderRecord | null> {
  return ordersCollection().findOne(
    { paymentId },
    session ? { session } : undefined
  );
}

export interface PaymentListResult {
  records: PaymentRecord[];
  total: number;
}

export async function findPayments(
  filter: Filter<PaymentDocument>,
  skip: number,
  limit: number
): Promise<PaymentListResult> {
  const collection = paymentsCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { records, total };
}

export async function findOrderIdsMatchingNumberSearch(
  pattern: RegExp
): Promise<ObjectId[]> {
  const orders = await ordersCollection()
    .find(
      { orderNumber: { $regex: pattern } },
      { projection: { _id: 1 } }
    )
    .limit(50)
    .toArray();
  return orders.map((order) => order._id);
}

export interface TransactionUserLookupRecord {
  _id: ObjectId;
  name: string;
  email: string;
  businessName?: string | null;
}

export async function findTransactionUsersByIds(
  ids: ObjectId[]
): Promise<TransactionUserLookupRecord[]> {
  if (ids.length === 0) return [];
  return getDb()
    .collection<TransactionUserLookupRecord>(COLLECTIONS.USERS)
    .find(
      { _id: { $in: ids } },
      { projection: { name: 1, email: 1, businessName: 1 } }
    )
    .toArray();
}

export interface TransactionListingLookupRecord {
  _id: ObjectId;
  title: string;
}

export async function findTransactionListingsByIds(
  ids: ObjectId[]
): Promise<TransactionListingLookupRecord[]> {
  if (ids.length === 0) return [];
  return getDb()
    .collection<TransactionListingLookupRecord>(COLLECTIONS.LISTINGS)
    .find({ _id: { $in: ids } }, { projection: { title: 1 } })
    .toArray();
}

export async function findTransactionOrdersByIds(
  ids: ObjectId[]
): Promise<OrderRecord[]> {
  if (ids.length === 0) return [];
  return ordersCollection()
    .find({ _id: { $in: ids } }, { projection: { orderNumber: 1 } })
    .toArray();
}
