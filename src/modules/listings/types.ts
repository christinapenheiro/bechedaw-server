import type { ObjectId, WithId } from "mongodb";
import type {
  ListingApprovalStatus,
  ListingCondition,
  ListingStatus,
} from "../../shared/constants/index.js";

export interface ListingLocation {
  city: string;
  area?: string;
}

export interface ListingDocument {
  title: string;
  description: string;
  images: string[];
  price: number;
  currency: "BDT";
  categoryId: ObjectId;
  condition: ListingCondition;
  location: ListingLocation;
  sellerId: ObjectId;
  approvalStatus: ListingApprovalStatus;
  status: ListingStatus;
  rejectionReason?: string | null;
  quantity: number;
  reservedBy?: ObjectId | null;
  reservedUntil?: Date | null;
  isFeatured: boolean;
  isPromoted: boolean;
  promotionExpiresAt?: Date | null;
  views: number;
  isDeleted: boolean;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ListingRecord = WithId<ListingDocument>;

export interface CategorySummaryDto {
  id: string;
  name: string;
  slug: string;
}

export interface PublicSellerDto {
  id: string;
  name: string;
  businessName: string | null;
  businessDescription: string | null;
  ratingAverage: number;
  ratingCount: number;
  createdAt: Date;
}

export interface AdminSellerDto extends PublicSellerDto {
  email: string;
  sellerStatus: string | null;
  isSuspended: boolean;
  isBanned: boolean;
}

export interface ListingDto {
  id: string;
  title: string;
  description: string;
  images: string[];
  price: number;
  currency: string;
  categoryId: string;
  condition: ListingCondition;
  location: ListingLocation;
  sellerId: string;
  approvalStatus: ListingApprovalStatus;
  status: ListingStatus;
  rejectionReason: string | null;
  quantity: number;
  isFeatured: boolean;
  isPromoted: boolean;
  views: number;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListingCardDto extends ListingDto {
  seller: PublicSellerDto | null;
  category: CategorySummaryDto | null;
}

export interface SellerListingDto extends ListingDto {
  category: CategorySummaryDto | null;
}

export interface AdminListingDto extends ListingDto {
  seller: AdminSellerDto | null;
  category: CategorySummaryDto | null;
}

export interface ListingDetailDto {
  listing: ListingDto;
  seller: PublicSellerDto | null;
  category: CategorySummaryDto | null;
}
