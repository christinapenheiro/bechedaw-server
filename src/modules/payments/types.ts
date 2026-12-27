import type { ObjectId, WithId } from "mongodb";
import type {
  EscrowStatus,
  ListingCondition,
  OrderStatus,
  PaymentStatus,
} from "../../shared/constants/index.js";

export interface PaymentDto {
  id: string;
  transactionId: string;
  orderId: string | null;
  listingId: string;
  buyerId: string;
  sellerId: string;
  amount: number;
  currency: "BDT";
  method: string;
  status: PaymentStatus;
  refundRefId: string | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminTransactionBuyerDto {
  id: string;
  name: string;
  email: string;
}

export interface AdminTransactionSellerDto {
  id: string;
  name: string;
  email: string;
  businessName: string | null;
}

export interface AdminTransactionDto extends PaymentDto {
  orderNumber: string | null;
  listingTitle: string | null;
  buyer: AdminTransactionBuyerDto | null;
  seller: AdminTransactionSellerDto | null;
}

export interface ShippingAddress {
  recipientName: string;
  phone: string;
  address: string;
  city: string;
}

export interface PaymentDocument {
  transactionId: string;
  orderId?: ObjectId | null;
  listingId: ObjectId;
  buyerId: ObjectId;
  sellerId: ObjectId;
  amount: number;
  currency: "BDT";
  method: string;
  status: PaymentStatus;
  shippingSnapshot: ShippingAddress;
  gatewayValId?: string | null;
  gatewayBankTranId?: string | null;
  gatewayResponse?: Record<string, unknown> | null;
  refundRefId?: string | null;
  refundedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PaymentRecord = WithId<PaymentDocument>;

export interface OrderItemSnapshot {
  title: string;
  image: string;
  condition: ListingCondition;
  unitPrice: number;
  quantity: number;
  categoryName: string;
}

export interface OrderRefundRequest {
  status: "none" | "pending" | "approved" | "rejected";
  reason?: string;
  requestedAt?: Date;
  resolvedBy?: ObjectId;
  resolvedAt?: Date;
  adminNote?: string;
}

export interface OrderAdminOverride {
  action: "complete" | "refund";
  adminId: ObjectId;
  reason: string;
  overriddenAt: Date;
}

export interface OrderDocument {
  orderNumber: string;
  paymentId: ObjectId;
  buyerId: ObjectId;
  sellerId: ObjectId;
  listingId: ObjectId;
  itemSnapshot: OrderItemSnapshot;
  amount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerPayoutAmount: number;
  currency: "BDT";
  status: OrderStatus;
  paymentStatus: "paid" | "refunded";
  escrowStatus: EscrowStatus;
  escrowReleasedAt?: Date | null;
  sellerConfirmedDelivery: boolean;
  sellerDeliveredAt?: Date | null;
  buyerConfirmedDelivery: boolean;
  buyerDeliveredAt?: Date | null;
  shippingAddress: ShippingAddress;
  courierName?: string | null;
  trackingNumber?: string | null;
  refundRequest?: OrderRefundRequest | null;
  adminOverride?: OrderAdminOverride | null;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderRecord = WithId<OrderDocument>;

export interface CheckoutInitiateResult {
  paymentUrl: string;
  transactionId: string;
  amount: number;
  currency: "BDT";
  expiresAt: string;
}

export type FinalizePaymentOutcome =
  | {
      ok: true;
      orderId: string;
      transactionId: string;
      alreadyProcessed: boolean;
    }
  | {
      ok: false;
      reason: "payment_not_found" | "payment_not_pending" | "listing_unavailable";
    };
