import { z } from "zod";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);

export const testimonialsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(12, "Limit must be at most 12")
    .default(6),
});

export type TestimonialsQuery = z.infer<typeof testimonialsQuerySchema>;

export const createReviewSchema = z.object({
  orderId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid order id"),
  rating: z
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5"),
  comment: z
    .string()
    .trim()
    .min(1, "Please write a review comment")
    .max(1000, "Review comment must be at most 1000 characters"),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const myReviewsQuerySchema = z.object({
  page: pageSchema,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type MyReviewsQuery = z.infer<typeof myReviewsQuerySchema>;

export const sellerReviewsQuerySchema = z.object({
  page: pageSchema,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50, "Limit must be at most 50")
    .default(10),
});

export type SellerReviewsQuery = z.infer<typeof sellerReviewsQuerySchema>;

export const sellerIdParamSchema = z.object({
  sellerId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid seller id"),
});

export type SellerIdParam = z.infer<typeof sellerIdParamSchema>;

export const adminReviewsQuerySchema = z.object({
  sellerId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid seller id").optional(),
  rating: z.coerce
    .number()
    .int("Rating must be a whole number")
    .min(1, "Rating must be between 1 and 5")
    .max(5, "Rating must be between 1 and 5")
    .optional(),
  page: pageSchema,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type AdminReviewsQuery = z.infer<typeof adminReviewsQuerySchema>;

export const reviewIdParamSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid review id"),
});

export type ReviewIdParam = z.infer<typeof reviewIdParamSchema>;
