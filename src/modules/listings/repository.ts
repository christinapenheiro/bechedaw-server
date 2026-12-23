import {
  ObjectId,
  type ClientSession,
  type Filter,
  type Sort,
  type WithId,
} from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { Role, SellerStatus } from "../../shared/constants/index.js";
import type { ListingDocument, ListingRecord } from "./types.js";

export const LISTING_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, createdAt: -1, _id: -1 },
  price_desc: { price: -1, createdAt: -1, _id: -1 },
  popular: { views: -1, createdAt: -1, _id: -1 },
} satisfies Record<string, Sort>;

function listingsCollection() {
  return getDb().collection<ListingDocument>(COLLECTIONS.LISTINGS);
}

function categoriesCollection() {
  return getDb().collection(COLLECTIONS.CATEGORIES);
}

function usersCollection() {
  return getDb().collection(COLLECTIONS.USERS);
}

export interface CategoryLookupRecord {
  _id: ObjectId;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface PublicSellerLookupRecord {
  _id: ObjectId;
  name: string;
  businessName?: string | null;
  businessDescription?: string | null;
  ratingAverage?: number;
  ratingCount?: number;
  createdAt: Date;
}

export interface AdminSellerLookupRecord extends PublicSellerLookupRecord {
  email: string;
  sellerStatus?: SellerStatus | null;
  isSuspended?: boolean;
  isBanned?: boolean;
}

export interface SellerVisibilityRecord {
  _id: ObjectId;
  role: Role;
  sellerStatus?: SellerStatus | null;
  isSuspended?: boolean;
  isBanned?: boolean;
}

export async function findActiveSellerIds(): Promise<ObjectId[]> {
  const sellers = await usersCollection()
    .find(
      {
        role: "seller",
        sellerStatus: "approved",
        isSuspended: { $ne: true },
        isBanned: { $ne: true },
      },
      { projection: { _id: 1 } }
    )
    .toArray();
  return sellers.map((seller) => seller._id);
}

export async function findActiveCategoryIds(): Promise<ObjectId[]> {
  const categories = await categoriesCollection()
    .find({ isActive: true }, { projection: { _id: 1 } })
    .toArray();
  return categories.map((category) => category._id);
}

export async function findActiveCategoryForFilter(
  identifier: string
): Promise<ObjectId | null> {
  const filter = /^[a-f0-9]{24}$/i.test(identifier)
    ? { _id: new ObjectId(identifier), isActive: true }
    : { slug: identifier, isActive: true };
  const category = await categoriesCollection().findOne(filter, {
    projection: { _id: 1 },
  });
  return category?._id ?? null;
}

export async function findCategoriesByIds(
  ids: ObjectId[],
  session?: ClientSession
): Promise<CategoryLookupRecord[]> {
  if (ids.length === 0) return [];
  return categoriesCollection()
    .find(
      { _id: { $in: ids } },
      {
        projection: { name: 1, slug: 1, isActive: 1 },
        ...(session ? { session } : {}),
      }
    )
    .toArray() as Promise<CategoryLookupRecord[]>;
}

export async function findPublicSellersByIds(
  ids: ObjectId[]
): Promise<PublicSellerLookupRecord[]> {
  if (ids.length === 0) return [];
  return usersCollection()
    .find(
      { _id: { $in: ids } },
      {
        projection: {
          name: 1,
          businessName: 1,
          businessDescription: 1,
          ratingAverage: 1,
          ratingCount: 1,
          createdAt: 1,
        },
      }
    )
    .toArray() as Promise<PublicSellerLookupRecord[]>;
}

export async function findAdminSellersByIds(
  ids: ObjectId[]
): Promise<AdminSellerLookupRecord[]> {
  if (ids.length === 0) return [];
  return usersCollection()
    .find(
      { _id: { $in: ids } },
      {
        projection: {
          name: 1,
          email: 1,
          businessName: 1,
          businessDescription: 1,
          ratingAverage: 1,
          ratingCount: 1,
          sellerStatus: 1,
          isSuspended: 1,
          isBanned: 1,
          createdAt: 1,
        },
      }
    )
    .toArray() as Promise<AdminSellerLookupRecord[]>;
}

export async function findSellerVisibility(
  sellerId: ObjectId
): Promise<SellerVisibilityRecord | null> {
  return usersCollection().findOne(
    { _id: sellerId },
    {
      projection: {
        role: 1,
        sellerStatus: 1,
        isSuspended: 1,
        isBanned: 1,
      },
    }
  ) as Promise<SellerVisibilityRecord | null>;
}

export async function findListingById(id: string): Promise<ListingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return listingsCollection().findOne({ _id: new ObjectId(id) });
}

export async function findListingByIdForSession(
  id: string,
  session?: ClientSession
): Promise<ListingRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return listingsCollection().findOne(
    { _id: new ObjectId(id) },
    session ? { session } : undefined
  );
}

export async function insertListing(
  record: ListingRecord,
  session?: ClientSession
): Promise<ListingRecord> {
  await listingsCollection().insertOne(record, session ? { session } : undefined);
  return record;
}

export interface ListingPatch {
  title?: string;
  description?: string;
  images?: string[];
  price?: number;
  categoryId?: ObjectId;
  condition?: ListingDocument["condition"];
  location?: ListingDocument["location"];
  quantity?: number;
  approvalStatus?: ListingDocument["approvalStatus"];
  status?: ListingDocument["status"];
  rejectionReason?: string | null;
  isFeatured?: boolean;
  isDeleted?: boolean;
  deletedAt?: Date | null;
  updatedAt?: Date;
}

export async function updateListing(
  filter: Filter<ListingDocument>,
  patch: ListingPatch,
  session?: ClientSession
): Promise<ListingRecord | null> {
  return listingsCollection().findOneAndUpdate(
    filter,
    { $set: patch },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

export interface ListingListResult {
  records: ListingRecord[];
  total: number;
}

export async function findListings(
  filter: Filter<ListingDocument>,
  sort: Sort,
  skip: number,
  limit: number
): Promise<ListingListResult> {
  const collection = listingsCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter).sort(sort).skip(skip).limit(limit).toArray(),
  ]);
  return { records, total };
}

export async function findFeaturedListings(
  filter: Filter<ListingDocument>,
  limit: number
): Promise<ListingRecord[]> {
  return listingsCollection()
    .find(filter)
    .sort(LISTING_SORTS.newest)
    .limit(limit)
    .toArray();
}

export async function incrementListingViews(listingId: ObjectId): Promise<number | null> {
  const updated = await listingsCollection().findOneAndUpdate(
    { _id: listingId },
    { $inc: { views: 1 } },
    { returnDocument: "after", projection: { views: 1 } }
  );
  return updated ? updated.views : null;
}

/**
 * Atomically reserves a purchasable listing for 15 minutes. Succeeds only when
 * the listing is approved, active, has stock and is unlocked or its previous
 * reservation has expired. Concurrent callers compete on this single update,
 * so only one reservation can win.
 */
export async function acquireListingCheckoutLock(
  listingId: ObjectId,
  buyerId: ObjectId,
  now: Date,
  reservedUntil: Date,
  session?: ClientSession
): Promise<ListingRecord | null> {
  return listingsCollection().findOneAndUpdate(
    {
      _id: listingId,
      isDeleted: { $ne: true },
      approvalStatus: "approved",
      status: "active",
      quantity: { $gte: 1 },
      $or: [
        { reservedBy: null },
        { reservedBy: { $exists: false } },
        { reservedUntil: null },
        { reservedUntil: { $exists: false } },
        { reservedUntil: { $lte: now } },
      ],
    },
    {
      $set: {
        reservedBy: buyerId,
        reservedUntil,
        updatedAt: now,
      },
    },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

/**
 * Clears the checkout reservation only when it still belongs to the given
 * buyer, leaving stock and listing status untouched (used on failure/cancel).
 */
export async function releaseListingCheckoutLock(
  listingId: ObjectId,
  buyerId: ObjectId,
  session?: ClientSession,
  now: Date = new Date()
): Promise<void> {
  await listingsCollection().updateOne(
    { _id: listingId, reservedBy: buyerId },
    { $set: { reservedBy: null, reservedUntil: null, updatedAt: now } },
    session ? { session } : undefined
  );
}

/**
 * Consumes one unit for a server-verified paid order and clears the
 * reservation. Rejects when stock is gone or another buyer currently holds an
 * unexpired reservation. Marks single-unit stock as `sold` when quantity
 * reaches zero.
 */
export async function consumeListingForVerifiedOrder(
  listingId: ObjectId,
  buyerId: ObjectId,
  now: Date,
  session?: ClientSession
): Promise<ListingRecord | null> {
  const updated = await listingsCollection().findOneAndUpdate(
    {
      _id: listingId,
      isDeleted: { $ne: true },
      status: "active",
      quantity: { $gte: 1 },
      $or: [
        { reservedBy: buyerId },
        { reservedBy: null },
        { reservedBy: { $exists: false } },
        { reservedUntil: { $lte: now } },
      ],
    },
    {
      $inc: { quantity: -1 },
      $set: { reservedBy: null, reservedUntil: null, updatedAt: now },
    },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );

  if (!updated) return null;

  if (updated.quantity <= 0) {
    await listingsCollection().updateOne(
      { _id: updated._id },
      { $set: { status: "sold", updatedAt: now } },
      session ? { session } : undefined
    );
    updated.status = "sold";
  }

  return updated;
}

export type ListingWithId = WithId<ListingDocument>;
