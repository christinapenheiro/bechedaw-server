import type {
  EscrowStatus,
  OrderStatus,
} from "../../shared/constants/index.js";
import type { OrderItemSnapshot, ShippingAddress } from "../payments/types.js";
import type { PaymentDto } from "../payments/types.js";

export type RefundRequestStatus = "none" | "pending" | "approved" | "rejected";

export interface OrderRefundRequestDto {
  status: RefundRequestStatus;
  reason: string | null;
  requestedAt: Date | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  adminNote: string | null;
}

export interface OrderAdminOverrideDto {
  action: "complete" | "refund";
  adminId: string;
  reason: string;
  overriddenAt: Date;
}

export interface OrderBuyerDto {
  id: string;
  name: string;
}

export interface OrderSellerDto {
  id: string;
  name: string;
  businessName: string | null;
  ratingAverage: number;
  ratingCount: number;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  paymentId: string;
  buyerId: string;
  sellerId: string;
  listingId: string;
  itemSnapshot: OrderItemSnapshot;
  amount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerPayoutAmount: number;
  currency: "BDT";
  status: OrderStatus;
  paymentStatus: "paid" | "refunded";
  escrowStatus: EscrowStatus;
  escrowReleasedAt: Date | null;
  sellerConfirmedDelivery: boolean;
  sellerDeliveredAt: Date | null;
  buyerConfirmedDelivery: boolean;
  buyerDeliveredAt: Date | null;
  shippingAddress: ShippingAddress;
  courierName: string | null;
  trackingNumber: string | null;
  refundRequest: OrderRefundRequestDto;
  adminOverride: OrderAdminOverrideDto | null;
  createdAt: Date;
  updatedAt: Date;
  buyer: OrderBuyerDto | null;
  seller: OrderSellerDto | null;
  payment: PaymentDto | null;
}

export interface AdminRefundDecisionResult {
  order: OrderDto;
  payment: PaymentDto | null;
}

export interface OrderListPage {
  items: OrderDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
