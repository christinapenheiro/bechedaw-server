import { ObjectId } from "mongodb";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaginationMeta } from "../../utils/response.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import { findOrderById, findOrdersByIds } from "../orders/repository.js";
import {
  findPublicUserSummaries,
  findUserById,
  updateUserRatingStats,
} from "../users/repository.js";
import {
  deleteReviewById,
  findReviewById,
  findReviewByOrderId,
  findReviews,
  findReviewRatingsBySellerId,
  findTestimonialReviews,
  insertReview,
} from "./repository.js";
import type { ReviewDto, ReviewRecord } from "./types.js";
import type {
  AdminReviewsQuery,
  CreateReviewInput,
  MyReviewsQuery,
  SellerReviewsQuery,
  TestimonialsQuery,
} from "./validation.js";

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

/**
 * Mean seller trust score + count. Keeps two decimal places to avoid float
 * noise while still allowing the UI to format consistently (e.g. 4.0).
 */
export function calculateRatingStats(ratings: number[]): {
  ratingAverage: number;
  ratingCount: number;
} {
  if (ratings.length === 0) {
    return { ratingAverage: 0, ratingCount: 0 };
  }
  const sum = ratings.reduce((total, rating) => total + rating, 0);
  return {
    ratingAverage: Math.round((sum / ratings.length) * 100) / 100,
    ratingCount: ratings.length,
  };
}

function buildMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

interface EnrichReviewsOptions {
  includeReviewer?: boolean;
  includeListing?: boolean;
  includeOrderNumber?: boolean;
}

async function enrichReviews(
  records: ReviewRecord[],
  options: EnrichReviewsOptions = {}
): Promise<ReviewDto[]> {
  if (records.length === 0) return [];

  const includeReviewer = options.includeReviewer === true;
  const includeOrder =
    options.includeListing === true || options.includeOrderNumber === true;

  const orderIds = new Map<string, ObjectId>();
  if (includeOrder) {
    for (const record of records) {
      orderIds.set(record.orderId.toHexString(), record.orderId);
    }
  }
  const reviewerIds = new Map<string, ObjectId>();
  if (includeReviewer) {
    for (const record of records) {
      reviewerIds.set(record.reviewerId.toHexString(), record.reviewerId);
    }
  }

  const [orders, reviewers] = await Promise.all([
    includeOrder ? findOrdersByIds([...orderIds.values()]) : Promise.resolve([]),
    includeReviewer
      ? findPublicUserSummaries([...reviewerIds.values()])
      : Promise.resolve([]),
  ]);
  const orderMap = new Map(orders.map((order) => [order._id.toHexString(), order]));
  const reviewerMap = new Map(
    reviewers.map((reviewer) => [reviewer._id.toHexString(), reviewer])
  );

  return records.map((record) => {
    const dto = toReviewDto(record);
    if (includeReviewer) {
      const reviewer = reviewerMap.get(record.reviewerId.toHexString());
      if (reviewer) {
        dto.reviewer = {
          id: reviewer._id.toHexString(),
          name: reviewer.name,
          image: reviewer.image ?? null,
        };
      }
    }
    if (includeOrder) {
      const order = orderMap.get(record.orderId.toHexString());
      if (options.includeOrderNumber) {
        dto.orderNumber = order?.orderNumber;
      }
      if (options.includeListing) {
        dto.listing = order
          ? {
              id: record.listingId.toHexString(),
              title: order.itemSnapshot.title,
              image: order.itemSnapshot.image || null,
            }
          : null;
      }
    }
    return dto;
  });
}

export interface ReviewListPage {
  items: ReviewDto[];
  meta: PaginationMeta;
}

export async function listTestimonialReviews(
  query: TestimonialsQuery
): Promise<ReviewDto[]> {
  const records = await findTestimonialReviews(query.limit);
  return records.map(toReviewDto);
}

export async function createReview(
  user: AuthenticatedUser,
  input: CreateReviewInput
): Promise<ReviewDto> {
  const reviewerId = new ObjectId(user.id);
  const orderId = new ObjectId(input.orderId);
  const existingOrder = await findOrderById(orderId);
  if (!existingOrder) {
    throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
  }
  if (!existingOrder.buyerId.equals(reviewerId)) {
    throw new ApiError(
      403,
      "Only the buyer of this order can submit a review.",
      "FORBIDDEN"
    );
  }
  if (existingOrder.status !== "completed") {
    throw new ApiError(
      409,
      "You can only review orders that are completed.",
      "ORDER_NOT_COMPLETED"
    );
  }

  const reviewId = new ObjectId();
  const now = new Date();
  const review: ReviewRecord = {
    _id: reviewId,
    orderId,
    reviewerId,
    sellerId: existingOrder.sellerId,
    listingId: existingOrder.listingId,
    rating: input.rating,
    comment: input.comment.trim(),
    createdAt: now,
  };

  try {
    await withOptionalTransaction(async (session) => {
      const order = await findOrderById(orderId, session);
      if (!order) {
        throw new ApiError(404, "Order not found.", "ORDER_NOT_FOUND");
      }
      if (!order.buyerId.equals(reviewerId)) {
        throw new ApiError(
          403,
          "Only the buyer of this order can submit a review.",
          "FORBIDDEN"
        );
      }
      if (order.status !== "completed") {
        throw new ApiError(
          409,
          "You can only review orders that are completed.",
          "ORDER_NOT_COMPLETED"
        );
      }

      const existing = await findReviewByOrderId(orderId, session);
      if (existing) {
        throw new ApiError(
          409,
          "You have already reviewed this order.",
          "REVIEW_ALREADY_EXISTS"
        );
      }

      await insertReview(review, session);

      const ratings = await findReviewRatingsBySellerId(order.sellerId, session);
      const stats = calculateRatingStats(ratings);
      await updateUserRatingStats(
        order.sellerId,
        stats.ratingAverage,
        stats.ratingCount,
        session
      );
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(
        409,
        "You have already reviewed this order.",
        "REVIEW_ALREADY_EXISTS"
      );
    }
    throw error;
  }

  return toReviewDto(review);
}

export async function listMyReviews(
  user: AuthenticatedUser,
  query: MyReviewsQuery
): Promise<ReviewListPage> {
  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findReviews(
    { reviewerId: new ObjectId(user.id) },
    skip,
    query.limit
  );
  return {
    items: await enrichReviews(records, {
      includeListing: true,
      includeOrderNumber: true,
    }),
    meta: buildMeta(query.page, query.limit, total),
  };
}

export async function listSellerReviews(
  sellerId: string,
  query: SellerReviewsQuery
): Promise<ReviewListPage> {
  const seller = await findUserById(sellerId);
  if (!seller || seller.role !== "seller") {
    throw new ApiError(404, "Seller not found.", "SELLER_NOT_FOUND");
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findReviews(
    { sellerId: new ObjectId(sellerId) },
    skip,
    query.limit
  );
  return {
    items: await enrichReviews(records, {
      includeReviewer: true,
      includeListing: true,
    }),
    meta: buildMeta(query.page, query.limit, total),
  };
}

export async function listAdminReviews(
  query: AdminReviewsQuery
): Promise<ReviewListPage> {
  const filter: Record<string, unknown> = {};
  if (query.sellerId) filter.sellerId = new ObjectId(query.sellerId);
  if (query.rating !== undefined) filter.rating = query.rating;

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findReviews(
    filter,
    skip,
    query.limit
  );
  return {
    items: await enrichReviews(records, {
      includeReviewer: true,
      includeListing: true,
      includeOrderNumber: true,
    }),
    meta: buildMeta(query.page, query.limit, total),
  };
}

export async function deleteAdminReview(
  reviewId: string
): Promise<{ deletedId: string }> {
  const id = new ObjectId(reviewId);
  const existing = await findReviewById(id);
  if (!existing) {
    throw new ApiError(404, "Review not found.", "REVIEW_NOT_FOUND");
  }

  await withOptionalTransaction(async (session) => {
    const deleted = await deleteReviewById(id, session);
    if (!deleted) {
      throw new ApiError(404, "Review not found.", "REVIEW_NOT_FOUND");
    }
    const ratings = await findReviewRatingsBySellerId(deleted.sellerId, session);
    const stats = calculateRatingStats(ratings);
    await updateUserRatingStats(
      deleted.sellerId,
      stats.ratingAverage,
      stats.ratingCount,
      session
    );
  });

  return { deletedId: id.toHexString() };
}
