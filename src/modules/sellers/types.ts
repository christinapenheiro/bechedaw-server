import type { ObjectId, WithId } from "mongodb";
import type { Role, SellerStatus } from "../../shared/constants/index.js";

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
  nidOrDocument: NidDocumentMeta;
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
  };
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
