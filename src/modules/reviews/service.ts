import { findTestimonialReviews } from "./repository.js";
import type { ReviewDto, ReviewRecord } from "./types.js";
import type { TestimonialsQuery } from "./validation.js";

export function toReviewDto(record: ReviewRecord): ReviewDto {
  return {
    id: record._id.toHexString(),
    orderId: record.orderId.toHexString(),
    reviewerId: record.reviewerId.toHexString(),
    sellerId: record.sellerId.toHexString(),
    listingId: record.listingId.toHexString(),
    rating: record.rating,
    comment: record.comment,
    createdAt: record.createdAt,
  };
}

export async function listTestimonialReviews(
  query: TestimonialsQuery
): Promise<ReviewDto[]> {
  const records = await findTestimonialReviews(query.limit);
  return records.map(toReviewDto);
}
