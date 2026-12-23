import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { ReviewDocument, ReviewRecord } from "./types.js";

/**
 * Homepage testimonials: only high-rated (4-5 star) reviews, newest first.
 */
export async function findTestimonialReviews(limit: number): Promise<ReviewRecord[]> {
  return getDb()
    .collection<ReviewDocument>(COLLECTIONS.REVIEWS)
    .find({ rating: { $gte: 4 } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();
}
