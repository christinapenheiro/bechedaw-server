import type { PaymentDto, PaymentRecord } from "./types.js";

/**
 * Safe payment projection for order/review responses. Gateway payloads and
 * internal bank/validation identifiers are never included.
 */
export function toPaymentDto(record: PaymentRecord): PaymentDto {
  return {
    id: record._id.toHexString(),
    transactionId: record.transactionId,
    orderId: record.orderId ? record.orderId.toHexString() : null,
    listingId: record.listingId.toHexString(),
    buyerId: record.buyerId.toHexString(),
    sellerId: record.sellerId.toHexString(),
    amount: record.amount,
    currency: "BDT",
    method: record.method,
    status: record.status,
    refundRefId: record.refundRefId ?? null,
    refundedAt: record.refundedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
