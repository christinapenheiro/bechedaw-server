import { Db } from "mongodb";

export const COLLECTIONS = {
  USERS: "user",
  CATEGORIES: "categories",
  LISTINGS: "listings",
  ORDERS: "orders",
  PAYMENTS: "payments",
  REVIEWS: "reviews",
  NOTIFICATIONS: "notifications",
  SELLER_APPLICATIONS: "sellerApplications",
} as const;

/**
 * Ensures all critical unique, partial-unique, compound, and text indexes exist.
 * Safe to run idempotently on every server startup.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    // users (aligned with Better Auth "user" collection)
    db.collection(COLLECTIONS.USERS).createIndex({ email: 1 }, { unique: true }),
    db.collection(COLLECTIONS.USERS).createIndex({ role: 1, createdAt: -1 }),

    // categories
    db.collection(COLLECTIONS.CATEGORIES).createIndex({ name: 1 }, { unique: true }),
    db.collection(COLLECTIONS.CATEGORIES).createIndex({ slug: 1 }, { unique: true }),

    // listings (dual status: approvalStatus + status)
    db.collection(COLLECTIONS.LISTINGS).createIndex({
      approvalStatus: 1,
      status: 1,
      isDeleted: 1,
      createdAt: -1,
    }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({
      approvalStatus: 1,
      status: 1,
      isDeleted: 1,
      price: 1,
    }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({
      approvalStatus: 1,
      status: 1,
      isDeleted: 1,
      views: -1,
    }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({
      categoryId: 1,
      condition: 1,
      "location.city": 1,
      price: 1,
    }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({ title: "text", description: "text" }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({ sellerId: 1, isDeleted: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.LISTINGS).createIndex({
      isFeatured: 1,
      approvalStatus: 1,
      status: 1,
    }),

    // payments (intent + verified transaction ledger)
    db.collection(COLLECTIONS.PAYMENTS).createIndex({ transactionId: 1 }, { unique: true }),
    db.collection(COLLECTIONS.PAYMENTS).createIndex({ buyerId: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.PAYMENTS).createIndex({ sellerId: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.PAYMENTS).createIndex({ status: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.PAYMENTS).createIndex({ createdAt: -1 }),

    // orders (created post-verified payment; 1 payment = max 1 order)
    db.collection(COLLECTIONS.ORDERS).createIndex({ paymentId: 1 }, { unique: true }),
    db.collection(COLLECTIONS.ORDERS).createIndex({ orderNumber: 1 }, { unique: true }),
    db.collection(COLLECTIONS.ORDERS).createIndex({ buyerId: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.ORDERS).createIndex({ sellerId: 1, status: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.ORDERS).createIndex({ status: 1, escrowStatus: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.ORDERS).createIndex({ createdAt: -1 }),

    // reviews (max 1 review per completed order)
    db.collection(COLLECTIONS.REVIEWS).createIndex({ orderId: 1 }, { unique: true }),
    db.collection(COLLECTIONS.REVIEWS).createIndex({ sellerId: 1, createdAt: -1 }),
    db.collection(COLLECTIONS.REVIEWS).createIndex({ reviewerId: 1, createdAt: -1 }),

    // notifications (Collection #7 — mandatory persistent in-app)
    db.collection(COLLECTIONS.NOTIFICATIONS).createIndex({
      recipientId: 1,
      isRead: 1,
      createdAt: -1,
    }),
    db.collection(COLLECTIONS.NOTIFICATIONS).createIndex({
      recipientId: 1,
      createdAt: -1,
    }),

    // sellerApplications (at most 1 pending application per user)
    db.collection(COLLECTIONS.SELLER_APPLICATIONS).createIndex(
      { userId: 1 },
      { unique: true, partialFilterExpression: { status: "pending" } }
    ),
    db.collection(COLLECTIONS.SELLER_APPLICATIONS).createIndex({ status: 1, createdAt: -1 }),
  ]);

  console.log("MongoDB indexes ensured successfully.");
}
