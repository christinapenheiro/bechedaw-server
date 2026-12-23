import { ObjectId } from "mongodb";
import type { PaginationMeta } from "../../utils/response.js";
import { ApiError } from "../../utils/ApiError.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import {
  addListingToWishlist,
  findUserById,
  findVisibleListingsByIds,
  getWishlistIds,
  listingExistsAndNotDeleted,
  removeListingFromWishlist,
  updateUserProfile,
  type ProfileUpdate,
  type UserRecord,
} from "./repository.js";
import type { UpdateProfileInput, WishlistQuery } from "./validation.js";
import type { UserProfile, WishlistListing } from "./types.js";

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
