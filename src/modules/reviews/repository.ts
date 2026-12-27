import type { ClientSession } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { Filter, ObjectId } from "mongodb";
import type { ReviewDocument, ReviewRecord } from "./types.js";

function reviewsCollection() {
  return getDb().collection<ReviewDocument>(COLLECTIONS.REVIEWS);
}

/**
 * Homepage testimonials: only high-rated (4-5 star) reviews, newest first.
 */
export async function findTestimonialReviews(limit: number): Promise<ReviewRecord[]> {
  return reviewsCollection()
    .find({ rating: { $gte: 4 } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();
}

export async function findReviewByOrderId(
  orderId: ObjectId,
  session?: ClientSession
): Promise<ReviewRecord | null> {
  return reviewsCollection().findOne(
    { orderId },
    session ? { session } : undefined
  );
}

export async function findReviewById(
  id: ObjectId,
  session?: ClientSession
): Promise<ReviewRecord | null> {
  return reviewsCollection().findOne(
    { _id: id },
    session ? { session } : undefined
  );
}

export async function insertReview(
  record: ReviewRecord,
  session?: ClientSession
): Promise<ReviewRecord> {
  await reviewsCollection().insertOne(record, session ? { session } : undefined);
  return record;
}

export async function findReviews(
  filter: Filter<ReviewDocument>,
  skip: number,
  limit: number,
  session?: ClientSession
): Promise<{ records: ReviewRecord[]; total: number }> {
  const collection = reviewsCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter, session ? { session } : undefined),
    collection
      .find(filter, session ? { session } : undefined)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);
  return { records, total };
}

export async function deleteReviewById(
  id: ObjectId,
  session?: ClientSession
): Promise<ReviewRecord | null> {
  return reviewsCollection().findOneAndDelete(
    { _id: id },
    { ...(session ? { session } : {}) }
  );
}

export async function findReviewRatingsBySellerId(
  sellerId: ObjectId,
  session?: ClientSession
): Promise<number[]> {
  const rows = await reviewsCollection()
    .find(
      { sellerId },
      {
        projection: { rating: 1 },
        ...(session ? { session } : {}),
      }
    )
    .toArray();
  return rows.map((row) => row.rating);
}
