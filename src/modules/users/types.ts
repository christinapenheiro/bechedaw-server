import type { ListingApprovalStatus, ListingCondition, ListingStatus, Role, SellerStatus } from "../../shared/constants/index.js";
import type { ObjectId } from "mongodb";
import type { OrderDto } from "../orders/types.js";

export interface UserDocument {
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  phone?: string | null;
  address?: string | null;
  role: Role;
  sellerStatus?: SellerStatus | null;
  businessName?: string | null;
  businessDescription?: string | null;
  isBanned: boolean;
  isSuspended: boolean;
  ratingAverage: number;
  ratingCount: number;
  wishlist?: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  phone: string | null;
  address: string | null;
  role: Role;
  sellerStatus: SellerStatus | null;
  businessName: string | null;
  businessDescription: string | null;
  isBanned: boolean;
  isSuspended: boolean;
  ratingAverage: number;
  ratingCount: number;
  wishlistCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  phone: string | null;
  address: string | null;
  role: Role;
  sellerStatus: SellerStatus | null;
  businessName: string | null;
  businessDescription: string | null;
  isBanned: boolean;
  isSuspended: boolean;
  ratingAverage: number;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminUserDetail {
  user: AdminUserDto;
  orders: OrderDto[];
}

export interface WishlistListing {
  id: string;
  title: string;
  price: number;
  currency: string;
  images: string[];
  condition: ListingCondition;
  location?: {
    city?: string;
    area?: string;
  };
  sellerId: string;
  approvalStatus: ListingApprovalStatus;
  status: ListingStatus;
  createdAt: Date;
}
