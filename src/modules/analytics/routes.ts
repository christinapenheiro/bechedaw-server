import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import {
  requireApprovedSeller,
  requireRole,
} from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleGetAdminAnalyticsOverview,
  handleGetBuyerAnalytics,
  handleGetSellerAnalytics,
} from "./controller.js";
import { analyticsMonthsQuerySchema } from "./validation.js";

export const analyticsRouter = Router();

analyticsRouter.get(
  "/buyer",
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("user", "seller"),
  asyncHandler(handleGetBuyerAnalytics)
);

analyticsRouter.get(
  "/seller",
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("seller"),
  requireApprovedSeller,
  validate({ query: analyticsMonthsQuerySchema }),
  asyncHandler(handleGetSellerAnalytics)
);

export const adminAnalyticsRouter = Router();

adminAnalyticsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminAnalyticsRouter.get(
  "/overview",
  validate({ query: analyticsMonthsQuerySchema }),
  asyncHandler(handleGetAdminAnalyticsOverview)
);
