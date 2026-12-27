import {
  ObjectId,
  type ClientSession,
  type Filter,
  type WithId,
} from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type {
  ListingApprovalStatus,
  ListingCondition,
  ListingStatus,
} from "../../shared/constants/index.js";
import {
  findActiveCategoryIds,
  findActiveSellerIds,
} from "../listings/repository.js";
import type { UserDocument, WishlistListing } from "./types.js";

export type UserRecord = WithId<UserDocument>;

interface ListingRecord {
  _id: ObjectId;
  title: string;
  price: number;
  currency?: string;
  images?: string[];
  condition: ListingCondition;
  location?: { city?: string; area?: string };
  sellerId: ObjectId;
  categoryId: ObjectId;
  approvalStatus: ListingApprovalStatus;
  status: ListingStatus;
  isDeleted?: boolean;
  createdAt: Date;
}

export interface ProfileUpdate {
  name?: string;
  phone?: string;
  address?: string;
  image?: string;
  businessName?: string;
  businessDescription?: string;
}

function usersCollection() {
  return getDb().collection<UserDocument>(COLLECTIONS.USERS);
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return usersCollection().findOne({ _id: new ObjectId(id) });
}

export async function updateUserProfile(
  id: string,
  patch: ProfileUpdate
): Promise<UserRecord | null> {
  const update: Partial<UserDocument> = { updatedAt: new Date() };

  if (patch.name !== undefined) update.name = patch.name;
  if (patch.phone !== undefined) update.phone = patch.phone;
  if (patch.address !== undefined) update.address = patch.address;
  if (patch.image !== undefined) update.image = patch.image;
  if (patch.businessName !== undefined) update.businessName = patch.businessName;
  if (patch.businessDescription !== undefined) {
    update.businessDescription = patch.businessDescription;
  }

  return usersCollection().findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: update },
    { returnDocument: "after" }
  );
}

const ADMIN_USER_PROJECTION = {
  name: 1,
  email: 1,
  emailVerified: 1,
  image: 1,
  phone: 1,
  address: 1,
  role: 1,
  sellerStatus: 1,
  businessName: 1,
  businessDescription: 1,
  isBanned: 1,
  isSuspended: 1,
  ratingAverage: 1,
  ratingCount: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

export interface AdminUserListResult {
  records: UserRecord[];
  total: number;
}

/**
 * Admin listing never projects credential/session fields; only the explicit
 * allow-listed profile and moderation columns are returned.
 */
export async function listAdminUsers(
  filter: Filter<UserDocument>,
  skip: number,
  limit: number
): Promise<AdminUserListResult> {
  const collection = usersCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection
      .find(filter, { projection: ADMIN_USER_PROJECTION })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { records, total };
}

export async function findAdminUserById(
  id: string
): Promise<UserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return usersCollection().findOne(
    { _id: new ObjectId(id) },
    { projection: ADMIN_USER_PROJECTION }
  );
}

export async function updateUserBanStatus(
  id: ObjectId,
  isBanned: boolean,
  updatedAt: Date,
  session?: ClientSession
): Promise<UserRecord | null> {
  return usersCollection().findOneAndUpdate(
    { _id: id, role: { $in: ["user", "seller"] } },
    { $set: { isBanned, updatedAt } },
    {
      returnDocument: "after",
      projection: ADMIN_USER_PROJECTION,
      ...(session ? { session } : {}),
    }
  );
}

export interface PromoteUserPatch {
  businessName: string;
  businessDescription: string;
  updatedAt: Date;
}

export async function promoteUserRecordToSeller(
  id: ObjectId,
  patch: PromoteUserPatch,
  session?: ClientSession
): Promise<UserRecord | null> {
  return usersCollection().findOneAndUpdate(
    { _id: id, role: "user", isBanned: { $ne: true } },
    {
      $set: {
        role: "seller",
        sellerStatus: "approved",
        businessName: patch.businessName,
        businessDescription: patch.businessDescription,
        isSuspended: false,
        updatedAt: patch.updatedAt,
      },
    },
    {
      returnDocument: "after",
      projection: ADMIN_USER_PROJECTION,
      ...(session ? { session } : {}),
    }
  );
}

export interface PublicUserSummaryRecord {
  _id: ObjectId;
  name: string;
  image?: string | null;
}

export async function findPublicUserSummaries(
  ids: ObjectId[],
  session?: ClientSession
): Promise<PublicUserSummaryRecord[]> {
  if (ids.length === 0) return [];
  return usersCollection()
    .find(
      { _id: { $in: ids } },
      {
        projection: { name: 1, image: 1 },
        ...(session ? { session } : {}),
      }
    )
    .toArray() as Promise<PublicUserSummaryRecord[]>;
}

/**
 * Stores the recomputed seller trust score inside the same transaction that
 * inserts/deletes a review.
 */
export async function updateUserRatingStats(
  userId: ObjectId,
  ratingAverage: number,
  ratingCount: number,
  session?: ClientSession
): Promise<void> {
  await usersCollection().updateOne(
    { _id: userId },
    {
      $set: {
        ratingAverage,
        ratingCount,
        updatedAt: new Date(),
      },
    },
    session ? { session } : undefined
  );
}

export async function getWishlistIds(userId: string): Promise<ObjectId[]> {
  const user = await usersCollection().findOne(
    { _id: new ObjectId(userId) },
    { projection: { wishlist: 1 } }
  );
  return user?.wishlist ?? [];
}

export async function addListingToWishlist(
  userId: string,
  listingId: ObjectId
): Promise<ObjectId[]> {
  const user = await usersCollection().findOneAndUpdate(
    { _id: new ObjectId(userId) },
    {
      $addToSet: { wishlist: listingId },
      $set: { updatedAt: new Date() },
    },
    { returnDocument: "after", projection: { wishlist: 1 } }
  );
  return user?.wishlist ?? [];
}

export async function removeListingFromWishlist(
  userId: string,
  listingId: ObjectId
): Promise<ObjectId[]> {
  const user = await usersCollection().findOneAndUpdate(
    { _id: new ObjectId(userId) },
    {
      $pull: { wishlist: listingId },
      $set: { updatedAt: new Date() },
    },
    { returnDocument: "after", projection: { wishlist: 1 } }
  );
  return user?.wishlist ?? [];
}

export async function listingExistsAndNotDeleted(listingId: ObjectId): Promise<boolean> {
  const listing = await getDb()
    .collection(COLLECTIONS.LISTINGS)
    .findOne({ _id: listingId, isDeleted: { $ne: true } }, { projection: { _id: 1 } });
  return listing !== null;
}

/**
 * Returns publicly visible listings matching the ids using the full BR-001
 * rule: approved + active + not deleted + approved/active seller (not
 * suspended or banned) + active category. Callers re-order the results using
 * the wishlist id order.
 */
export async function findVisibleListingsByIds(ids: ObjectId[]): Promise<WishlistListing[]> {
  if (ids.length === 0) return [];

  const [activeSellerIds, activeCategoryIds] = await Promise.all([
    findActiveSellerIds(),
    findActiveCategoryIds(),
  ]);
  if (activeSellerIds.length === 0 || activeCategoryIds.length === 0) return [];

  const docs = await getDb()
    .collection<ListingRecord>(COLLECTIONS.LISTINGS)
    .find(
      {
        _id: { $in: ids },
        approvalStatus: "approved",
        status: "active",
        isDeleted: false,
        sellerId: { $in: activeSellerIds },
        categoryId: { $in: activeCategoryIds },
      },
      {
        projection: {
          title: 1,
          price: 1,
          currency: 1,
          images: 1,
          condition: 1,
          location: 1,
          sellerId: 1,
          approvalStatus: 1,
          status: 1,
          createdAt: 1,
        },
      }
    )
    .toArray();

  return docs.map((doc) => ({
    id: doc._id.toHexString(),
    title: doc.title,
    price: doc.price,
    currency: doc.currency ?? "BDT",
    images: doc.images ?? [],
    condition: doc.condition,
    ...(doc.location ? { location: doc.location } : {}),
    sellerId: doc.sellerId.toHexString(),
    approvalStatus: doc.approvalStatus,
    status: doc.status,
    createdAt: doc.createdAt,
  }));
}
