import { ObjectId, type Filter } from "mongodb";
import type { PaginationMeta } from "../../utils/response.js";
import { ApiError } from "../../utils/ApiError.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import { createNotification } from "../notifications/repository.js";
import { listBuyerOrdersForAdmin } from "../orders/service.js";
import { findPendingApplication, insertApplication } from "../sellers/repository.js";
import { toSellerApplicationDto } from "../sellers/service.js";
import type {
  SellerApplicationDto,
  SellerApplicationRecord,
} from "../sellers/types.js";
import {
  addListingToWishlist,
  findAdminUserById,
  findUserById,
  findVisibleListingsByIds,
  getWishlistIds,
  listAdminUsers,
  listingExistsAndNotDeleted,
  promoteUserRecordToSeller,
  removeListingFromWishlist,
  updateUserBanStatus,
  updateUserProfile,
  type ProfileUpdate,
  type UserRecord,
} from "./repository.js";
import type {
  AdminUserDetail,
  AdminUserDto,
  UserDocument,
  UserProfile,
  WishlistListing,
} from "./types.js";
import type {
  AdminUsersQuery,
  BanUserInput,
  PromoteSellerInput,
  UpdateProfileInput,
  WishlistQuery,
} from "./validation.js";

export function toUserProfile(record: UserRecord): UserProfile {
  return {
    id: record._id.toHexString(),
    name: record.name,
    email: record.email,
    emailVerified: Boolean(record.emailVerified),
    image: record.image ?? null,
    phone: record.phone ?? null,
    address: record.address ?? null,
    role: record.role,
    sellerStatus: record.sellerStatus ?? null,
    businessName: record.businessName ?? null,
    businessDescription: record.businessDescription ?? null,
    isBanned: Boolean(record.isBanned),
    isSuspended: Boolean(record.isSuspended),
    ratingAverage: record.ratingAverage ?? 0,
    ratingCount: record.ratingCount ?? 0,
    wishlistCount: record.wishlist?.length ?? 0,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function countVisibleWishlist(ids: ObjectId[]): Promise<number> {
  if (ids.length === 0) return 0;
  const visible = await findVisibleListingsByIds(ids);
  return visible.length;
}

/**
 * Profile `wishlistCount` reflects saved listings the buyer can actually see
 * in their wishlist (same public visibility rules as the wishlist list API).
 */
async function withVisibleWishlistCount(record: UserRecord): Promise<UserProfile> {
  const profile = toUserProfile(record);
  const wishlistCount = await countVisibleWishlist(record.wishlist ?? []);
  return { ...profile, wishlistCount };
}

export async function getOwnProfile(userId: string): Promise<UserProfile> {
  const record = await findUserById(userId);
  if (!record) {
    throw new ApiError(401, "Account no longer exists.", "UNAUTHORIZED");
  }
  return withVisibleWishlistCount(record);
}

export async function updateOwnProfile(
  user: AuthenticatedUser,
  input: UpdateProfileInput
): Promise<UserProfile> {
  const touchesBusinessInfo =
    input.businessName !== undefined || input.businessDescription !== undefined;

  if (touchesBusinessInfo && user.role !== "seller") {
    throw new ApiError(
      403,
      "Only seller accounts can update business information.",
      "FORBIDDEN"
    );
  }

  const patch: ProfileUpdate = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.address !== undefined) patch.address = input.address;
  if (input.profileImage !== undefined) patch.image = input.profileImage;
  if (input.businessName !== undefined) patch.businessName = input.businessName;
  if (input.businessDescription !== undefined) {
    patch.businessDescription = input.businessDescription;
  }

  const updated = await updateUserProfile(user.id, patch);
  if (!updated) {
    throw new ApiError(401, "Account no longer exists.", "UNAUTHORIZED");
  }
  return withVisibleWishlistCount(updated);
}

export interface WishlistPage {
  items: WishlistListing[];
  meta: PaginationMeta;
}

export async function getWishlist(
  userId: string,
  query: WishlistQuery
): Promise<WishlistPage> {
  const ids = await getWishlistIds(userId);
  // Newest additions first.
  const orderedIds = [...ids].reverse();
  const listings = await findVisibleListingsByIds(orderedIds);

  const byId = new Map(listings.map((listing) => [listing.id, listing]));
  const visible = orderedIds
    .map((id) => byId.get(id.toHexString()))
    .filter((listing): listing is WishlistListing => listing !== undefined);

  const total = visible.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
  const start = (query.page - 1) * query.limit;

  return {
    items: visible.slice(start, start + query.limit),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function addWishlistItem(
  userId: string,
  listingId: string
): Promise<{ wishlistCount: number }> {
  const listingOid = new ObjectId(listingId);
  const exists = await listingExistsAndNotDeleted(listingOid);
  if (!exists) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const wishlist = await addListingToWishlist(userId, listingOid);
  return { wishlistCount: await countVisibleWishlist(wishlist) };
}

export async function removeWishlistItem(
  userId: string,
  listingId: string
): Promise<{ wishlistCount: number }> {
  const listingOid = new ObjectId(listingId);
  const wishlist = await removeListingFromWishlist(userId, listingOid);
  return { wishlistCount: await countVisibleWishlist(wishlist) };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function toAdminUserDto(record: UserRecord): AdminUserDto {
  return {
    id: record._id.toHexString(),
    name: record.name,
    email: record.email,
    emailVerified: Boolean(record.emailVerified),
    image: record.image ?? null,
    phone: record.phone ?? null,
    address: record.address ?? null,
    role: record.role,
    sellerStatus: record.sellerStatus ?? null,
    businessName: record.businessName ?? null,
    businessDescription: record.businessDescription ?? null,
    isBanned: Boolean(record.isBanned),
    isSuspended: Boolean(record.isSuspended),
    ratingAverage: record.ratingAverage ?? 0,
    ratingCount: record.ratingCount ?? 0,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export interface AdminUserPage {
  items: AdminUserDto[];
  meta: PaginationMeta;
}

export async function listAdminUserAccounts(
  query: AdminUsersQuery
): Promise<AdminUserPage> {
  const filter: Filter<UserDocument> = { role: "user" };
  if (query.isBanned !== undefined) filter.isBanned = query.isBanned;

  const search = query.search?.trim();
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { name: { $regex: pattern } },
      { email: { $regex: pattern } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await listAdminUsers(filter, skip, query.limit);
  return {
    items: records.map(toAdminUserDto),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminUserDetail(
  userId: string
): Promise<AdminUserDetail> {
  const record = await findAdminUserById(userId);
  if (!record) {
    throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
  }
  const orders = await listBuyerOrdersForAdmin(record._id.toHexString());
  return { user: toAdminUserDto(record), orders };
}

export async function setUserBan(
  admin: AuthenticatedUser,
  userId: string,
  input: BanUserInput
): Promise<{ _id: string; isBanned: boolean }> {
  const target = await findAdminUserById(userId);
  if (!target) {
    throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
  }

  if (target._id.toHexString() === admin.id) {
    throw new ApiError(
      403,
      "You cannot ban your own administrator account.",
      "CANNOT_BAN_SELF"
    );
  }
  if (target.role === "admin") {
    throw new ApiError(
      403,
      "Administrator accounts cannot be banned.",
      "CANNOT_BAN_ADMIN"
    );
  }
  if (target.role !== "user" && target.role !== "seller") {
    throw new ApiError(
      400,
      "Only buyer or seller accounts can be banned.",
      "INVALID_TARGET_ROLE"
    );
  }

  if (Boolean(target.isBanned) === input.isBanned) {
    return {
      _id: target._id.toHexString(),
      isBanned: Boolean(target.isBanned),
    };
  }

  const now = new Date();
  const reason = input.reason?.trim() || null;

  const updated = await withOptionalTransaction(async (session) => {
    const next = await updateUserBanStatus(
      target._id,
      input.isBanned,
      now,
      session
    );
    if (!next) {
      throw new ApiError(
        409,
        "The account could not be updated. Please refresh and try again.",
        "USER_STATE_CHANGED"
      );
    }

    if (!input.isBanned) {
      await createNotification(
        {
          recipientId: target._id,
          type: "admin_action",
          title: "Account restored",
          message: reason
            ? `Your account has been restored by an administrator. Reason: ${reason}`
            : "Your account has been restored by an administrator. You can sign in and use Bechedaw again.",
        },
        session
      );
    }

    return next;
  });

  return {
    _id: updated._id.toHexString(),
    isBanned: Boolean(updated.isBanned),
  };
}

export interface PromoteSellerResult {
  user: AdminUserDto;
  application: SellerApplicationDto;
}

export async function promoteUserToSeller(
  admin: AuthenticatedUser,
  userId: string,
  input: PromoteSellerInput
): Promise<PromoteSellerResult> {
  const target = await findAdminUserById(userId);
  if (!target) {
    throw new ApiError(404, "User not found.", "USER_NOT_FOUND");
  }
  if (target.role !== "user") {
    throw new ApiError(
      400,
      "Only buyer accounts can be promoted to seller.",
      "INVALID_TARGET_ROLE"
    );
  }
  if (target.isBanned) {
    throw new ApiError(
      409,
      "Banned accounts cannot be promoted to seller.",
      "ACCOUNT_BANNED"
    );
  }

  const pending = await findPendingApplication(target._id.toHexString());
  if (pending) {
    throw new ApiError(
      409,
      "This user already has a pending seller application. Review that application instead.",
      "PENDING_APPLICATION_EXISTS"
    );
  }

  const applicationId = new ObjectId();
  const now = new Date();
  const businessName = input.businessName?.trim() || target.name;
  const businessDescription = input.businessDescription?.trim() || "";

  const application: SellerApplicationRecord = {
    _id: applicationId,
    userId: target._id,
    applicationType: "admin_promoted",
    businessName,
    businessDescription,
    nidOrDocument: null,
    status: "approved",
    rejectionReason: null,
    reviewedBy: new ObjectId(admin.id),
    reviewedAt: now,
    createdAt: now,
  };

  const updatedUser = await withOptionalTransaction(async (session) => {
    const next = await promoteUserRecordToSeller(
      target._id,
      { businessName, businessDescription, updatedAt: now },
      session
    );
    if (!next) {
      throw new ApiError(
        409,
        "The user account changed before promotion could be applied.",
        "USER_STATE_CHANGED"
      );
    }

    await insertApplication(application, session);
    await createNotification(
      {
        recipientId: target._id,
        type: "seller_application",
        title: "Seller account approved",
        message:
          "An administrator promoted your account to an approved seller. You can now access your seller dashboard and create listings.",
        entityType: "sellerApplication",
        entityId: applicationId,
      },
      session
    );

    return next;
  });

  return {
    user: toAdminUserDto(updatedUser),
    application: toSellerApplicationDto(application),
  };
}
