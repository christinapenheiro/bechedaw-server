import type { ObjectId, WithId } from "mongodb";
import type {
  Role,
  SellerStatus,
} from "../../shared/constants/index.js";
import type { AdminListingDto } from "../listings/types.js";
import type { OrderDto } from "../orders/types.js";

export type SellerApplicationType = "self_applied" | "admin_promoted";
export type SellerApplicationStatus = "pending" | "approved" | "rejected";

export interface NidDocumentMeta {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SellerApplicationDocument {
  userId: ObjectId;
  applicationType: SellerApplicationType;
  businessName: string;
  businessDescription: string;
  nidOrDocument?: NidDocumentMeta | null;
  status: SellerApplicationStatus;
  rejectionReason?: string | null;
  reviewedBy?: ObjectId | null;
  reviewedAt?: Date | null;
  createdAt: Date;
}

export type SellerApplicationRecord = WithId<SellerApplicationDocument>;

export interface SellerApplicationDto {
  id: string;
  userId: string;
  applicationType: SellerApplicationType;
  businessName: string;
  businessDescription: string;
  nidOrDocument: {
    mimeType: string;
    sizeBytes: number;
  } | null;
  status: SellerApplicationStatus;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface ApplicantSummary {
  id: string;
  name: string;
  email: string;
  role: Role;
  sellerStatus: SellerStatus | null;
  isBanned: boolean;
  isSuspended: boolean;
}

export interface AdminSellerApplicationDto extends SellerApplicationDto {
  applicant: ApplicantSummary | null;
}

export interface AdminSellerAccountDto {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  image: string | null;
  businessName: string | null;
  businessDescription: string | null;
  sellerStatus: SellerStatus | null;
  isSuspended: boolean;
  isBanned: boolean;
  ratingAverage: number;
  ratingCount: number;
  listingsCount: number;
  salesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SellerSalesSummaryDto {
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

export interface AdminSellerOverviewDto {
  seller: AdminSellerAccountDto;
  listings: AdminListingDto[];
  sales: SellerSalesSummaryDto;
}
