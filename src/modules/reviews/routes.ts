import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleCreateReview,
  handleDeleteAdminReview,
  handleListAdminReviews,
  handleListMyReviews,
  handleListSellerReviews,
  handleListTestimonials,
} from "./controller.js";
import {
  adminReviewsQuerySchema,
  createReviewSchema,
  myReviewsQuerySchema,
  reviewIdParamSchema,
  sellerIdParamSchema,
  sellerReviewsQuerySchema,
  testimonialsQuerySchema,
} from "./validation.js";

export const reviewsRouter = Router();

reviewsRouter.get(
  "/testimonials",
  validate({ query: testimonialsQuerySchema }),
  asyncHandler(handleListTestimonials)
);

reviewsRouter.get(
  "/seller/:sellerId",
  validate({
    params: sellerIdParamSchema,
    query: sellerReviewsQuerySchema,
  }),
  asyncHandler(handleListSellerReviews)
);

reviewsRouter.post(
  "/",
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("user", "seller"),
  validate({ body: createReviewSchema }),
  asyncHandler(handleCreateReview)
);

reviewsRouter.get(
  "/my-reviews",
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("user", "seller"),
  validate({ query: myReviewsQuerySchema }),
  asyncHandler(handleListMyReviews)
);

export const adminReviewsRouter = Router();

adminReviewsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminReviewsRouter.get(
  "/",
  validate({ query: adminReviewsQuerySchema }),
  asyncHandler(handleListAdminReviews)
);

adminReviewsRouter.delete(
  "/:id",
  validate({ params: reviewIdParamSchema }),
  asyncHandler(handleDeleteAdminReview)
);
