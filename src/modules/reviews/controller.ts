import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  createReview,
  deleteAdminReview,
  listAdminReviews,
  listMyReviews,
  listSellerReviews,
  listTestimonialReviews,
} from "./service.js";
import type {
  AdminReviewsQuery,
  CreateReviewInput,
  MyReviewsQuery,
  ReviewIdParam,
  SellerIdParam,
  SellerReviewsQuery,
  TestimonialsQuery,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleListTestimonials(
  req: Request,
  res: Response
): Promise<Response> {
  const query = req.query as unknown as TestimonialsQuery;
  const reviews = await listTestimonialReviews(query);
  return sendSuccess(res, reviews, "Testimonials retrieved successfully");
}

export async function handleCreateReview(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const review = await createReview(user, req.body as CreateReviewInput);
  return sendSuccess(res, review, "Review submitted successfully", 201);
}

export async function handleListMyReviews(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await listMyReviews(user, req.query as unknown as MyReviewsQuery);
  return sendSuccess(
    res,
    result.items,
    "Reviews retrieved successfully",
    200,
    result.meta
  );
}

export async function handleListSellerReviews(
  req: Request,
  res: Response
): Promise<Response> {
  const { sellerId } = req.params as unknown as SellerIdParam;
  const result = await listSellerReviews(
    sellerId,
    req.query as unknown as SellerReviewsQuery
  );
  return sendSuccess(
    res,
    result.items,
    "Seller reviews retrieved successfully",
    200,
    result.meta
  );
}

export async function handleListAdminReviews(
  req: Request,
  res: Response
): Promise<Response> {
  const result = await listAdminReviews(
    req.query as unknown as AdminReviewsQuery
  );
  return sendSuccess(
    res,
    result.items,
    "Reviews retrieved successfully",
    200,
    result.meta
  );
}

export async function handleDeleteAdminReview(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ReviewIdParam;
  const result = await deleteAdminReview(id);
  return sendSuccess(res, result, "Review deleted successfully");
}
