import type { ClientSession, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { OrderDocument, OrderRecord, PaymentDocument, PaymentRecord } from "./types.js";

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
