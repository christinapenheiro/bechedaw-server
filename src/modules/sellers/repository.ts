import { ObjectId, type ClientSession, type Filter, type WithId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { Role, SellerStatus } from "../../shared/constants/index.js";
import type {
  ApplicantSummary,
  SellerApplicationDocument,
  SellerApplicationRecord,
  SellerApplicationStatus,
} from "./types.js";

interface ReviewableUserRecord {
  _id: ObjectId;
  role: Role;
  sellerStatus?: SellerStatus | null;
}

export interface SellerReviewUserPatch {
  role?: "seller";
  sellerStatus?: SellerStatus;
  businessName?: string;
  businessDescription?: string;
  updatedAt: Date;
}

function applicationsCollection() {
  return getDb().collection<SellerApplicationDocument>(COLLECTIONS.SELLER_APPLICATIONS);
}

function usersCollection() {
  return getDb().collection(COLLECTIONS.USERS);
}

export async function findPendingApplication(
  userId: string
): Promise<SellerApplicationRecord | null> {
  return applicationsCollection().findOne({
    userId: new ObjectId(userId),
    status: "pending",
  });
}

export async function findLatestApplication(
  userId: string
): Promise<SellerApplicationRecord | null> {
  return applicationsCollection().findOne(
    { userId: new ObjectId(userId) },
    { sort: { createdAt: -1 } }
  );
}

export async function findApplicationsByUser(
  userId: string
): Promise<SellerApplicationRecord[]> {
  return applicationsCollection()
    .find({ userId: new ObjectId(userId) })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function findApplicationById(
  id: string
): Promise<SellerApplicationRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return applicationsCollection().findOne({ _id: new ObjectId(id) });
}

export async function insertApplication(
  record: SellerApplicationRecord,
  session?: ClientSession
): Promise<void> {
  await applicationsCollection().insertOne(record, session ? { session } : undefined);
}

export async function reviewPendingApplication(
  id: string,
  patch: {
    status: SellerApplicationStatus;
    rejectionReason: string | null;
    reviewedBy: ObjectId;
    reviewedAt: Date;
  },
  session?: ClientSession
): Promise<SellerApplicationRecord | null> {
  return applicationsCollection().findOneAndUpdate(
    { _id: new ObjectId(id), status: "pending" },
    { $set: patch },
    { returnDocument: "after", ...(session ? { session } : {}) }
  );
}

export async function findUserForSellerReview(
  userId: ObjectId,
  session?: ClientSession
): Promise<ReviewableUserRecord | null> {
  return usersCollection().findOne(
    { _id: userId },
    {
      projection: { _id: 1, role: 1, sellerStatus: 1 },
      ...(session ? { session } : {}),
    }
  ) as Promise<ReviewableUserRecord | null>;
}

export async function updateUserForSellerReview(
  userId: ObjectId,
  patch: SellerReviewUserPatch,
  session?: ClientSession
): Promise<void> {
  await usersCollection().updateOne(
    { _id: userId },
    { $set: patch },
    session ? { session } : undefined
  );
}

export interface AdminSellerUserDocument {
  name: string;
  email: string;
  phone?: string | null;
  image?: string | null;
  role: Role;
  sellerStatus?: SellerStatus | null;
  businessName?: string | null;
  businessDescription?: string | null;
  isSuspended: boolean;
  isBanned: boolean;
  ratingAverage?: number;
  ratingCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

export type AdminSellerUserRecord = WithId<AdminSellerUserDocument>;

const ADMIN_SELLER_PROJECTION = {
  name: 1,
  email: 1,
  phone: 1,
  image: 1,
  role: 1,
  sellerStatus: 1,
  businessName: 1,
  businessDescription: 1,
  isSuspended: 1,
  isBanned: 1,
  ratingAverage: 1,
  ratingCount: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

function adminSellersCollection() {
  return getDb().collection<AdminSellerUserDocument>(COLLECTIONS.USERS);
}

export interface AdminSellerListResult {
  records: AdminSellerUserRecord[];
  total: number;
}

export async function listSellerAccountsForAdmin(
  filter: Filter<AdminSellerUserDocument>,
  skip: number,
  limit: number
): Promise<AdminSellerListResult> {
  const collection = adminSellersCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection
      .find(filter, { projection: ADMIN_SELLER_PROJECTION })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { records, total };
}

export async function findSellerAccountById(
  id: string
): Promise<AdminSellerUserRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return adminSellersCollection().findOne(
    { _id: new ObjectId(id), role: "seller" },
    { projection: ADMIN_SELLER_PROJECTION }
  );
}

export async function updateSellerSuspension(
  id: ObjectId,
  isSuspended: boolean,
  updatedAt: Date,
  session?: ClientSession
): Promise<AdminSellerUserRecord | null> {
  return adminSellersCollection().findOneAndUpdate(
    { _id: id, role: "seller" },
    { $set: { isSuspended, updatedAt } },
    {
      returnDocument: "after",
      projection: ADMIN_SELLER_PROJECTION,
      ...(session ? { session } : {}),
    }
  );
}

async function countCollectionBySellerIds(
  collectionName: string,
  sellerIds: ObjectId[],
  extraMatch: Record<string, unknown> = {}
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (sellerIds.length === 0) return counts;

  const rows = await getDb()
    .collection(collectionName)
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { sellerId: { $in: sellerIds }, ...extraMatch } },
      { $group: { _id: "$sellerId", count: { $sum: 1 } } },
    ])
    .toArray();

  for (const row of rows) {
    counts.set(row._id.toHexString(), row.count);
  }
  return counts;
}

export async function countNonDeletedListingsBySellerIds(
  sellerIds: ObjectId[]
): Promise<Map<string, number>> {
  return countCollectionBySellerIds(COLLECTIONS.LISTINGS, sellerIds, {
    isDeleted: { $ne: true },
  });
}

export async function countOrdersBySellerIds(
  sellerIds: ObjectId[]
): Promise<Map<string, number>> {
  return countCollectionBySellerIds(COLLECTIONS.ORDERS, sellerIds);
}

export interface AdminApplicationListResult {
  records: SellerApplicationRecord[];
  total: number;
  applicants: Map<string, ApplicantSummary>;
}

export async function listApplicationsForAdmin(
  filter: { status?: SellerApplicationStatus },
  skip: number,
  limit: number
): Promise<AdminApplicationListResult> {
  const collection = applicationsCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
  ]);

  const uniqueUserIds = [...new Set(records.map((record) => record.userId.toHexString()))];
  const applicants = new Map<string, ApplicantSummary>();

  if (uniqueUserIds.length > 0) {
    const users = await usersCollection()
      .find(
        { _id: { $in: uniqueUserIds.map((id) => new ObjectId(id)) } },
        {
          projection: {
            name: 1,
            email: 1,
            role: 1,
            sellerStatus: 1,
            isBanned: 1,
            isSuspended: 1,
          },
        }
      )
      .toArray();

    for (const user of users) {
      applicants.set(user._id.toHexString(), {
        id: user._id.toHexString(),
        name: typeof user.name === "string" ? user.name : "",
        email: typeof user.email === "string" ? user.email : "",
        role: user.role as Role,
        sellerStatus: (user.sellerStatus as SellerStatus | null | undefined) ?? null,
        isBanned: Boolean(user.isBanned),
        isSuspended: Boolean(user.isSuspended),
      });
    }
  }

  return { records, total, applicants };
}
