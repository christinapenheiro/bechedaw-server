import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleGetDocument,
  handleGetMyApplications,
  handleListSellerApplications,
  handleReviewSellerApplication,
  handleSubmitSellerApplication,
} from "./controller.js";
import {
  createSellerApplicationSchema,
  reviewSellerApplicationSchema,
  sellerApplicationIdParamSchema,
  sellerApplicationListQuerySchema,
} from "./validation.js";

export const sellerApplicationsRouter = Router();

sellerApplicationsRouter.use(verifyJwt, verifyTokenSubject, loadActiveUser);

sellerApplicationsRouter.post(
  "/",
  requireRole("user", "seller"),
  validate({ body: createSellerApplicationSchema }),
  asyncHandler(handleSubmitSellerApplication)
);

sellerApplicationsRouter.get(
  "/me",
  requireRole("user", "seller"),
  asyncHandler(handleGetMyApplications)
);

sellerApplicationsRouter.get(
  "/:id/document",
  requireRole("user", "seller", "admin"),
  validate({ params: sellerApplicationIdParamSchema }),
  asyncHandler(handleGetDocument)
);

export const adminSellerApplicationsRouter = Router();

adminSellerApplicationsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminSellerApplicationsRouter.get(
  "/",
  validate({ query: sellerApplicationListQuerySchema }),
  asyncHandler(handleListSellerApplications)
);

adminSellerApplicationsRouter.get(
  "/:id/document",
  validate({ params: sellerApplicationIdParamSchema }),
  asyncHandler(handleGetDocument)
);

adminSellerApplicationsRouter.patch(
  "/:id/review",
  validate({
    params: sellerApplicationIdParamSchema,
    body: reviewSellerApplicationSchema,
  }),
  asyncHandler(handleReviewSellerApplication)
);
