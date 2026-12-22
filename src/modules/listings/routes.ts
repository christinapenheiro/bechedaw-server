import { Router } from "express";
import {
  loadActiveUser,
  loadOptionalActiveUser,
  optionalVerifyJwt,
  verifyTokenSubject,
} from "../../middleware/auth.js";
import { requireApprovedSeller, requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleCreateListing,
  handleDeleteAdminListing,
  handleDeleteSellerListing,
  handleFeatureListing,
  handleGetPublicListing,
  handleListAdminListings,
  handleListFeaturedListings,
  handleListPublicListings,
  handleListSellerListings,
  handleModerateListing,
  handleRecordListingView,
  handleUpdateSellerListing,
  handleUpdateSellerListingStatus,
} from "./controller.js";
import {
  adminDeleteListingSchema,
  adminListingListQuerySchema,
  createListingSchema,
  featureListingSchema,
  featuredListingsQuerySchema,
  listingIdParamSchema,
  moderateListingSchema,
  publicListingListQuerySchema,
  sellerListingListQuerySchema,
  updateListingSchema,
  updateListingStatusSchema,
} from "./validation.js";

export const listingsRouter = Router();

listingsRouter.get(
  "/",
  validate({ query: publicListingListQuerySchema }),
  asyncHandler(handleListPublicListings)
);

listingsRouter.get(
  "/featured",
  validate({ query: featuredListingsQuerySchema }),
  asyncHandler(handleListFeaturedListings)
);

listingsRouter.get(
  "/:id",
  optionalVerifyJwt,
  loadOptionalActiveUser,
  validate({ params: listingIdParamSchema }),
  asyncHandler(handleGetPublicListing)
);

listingsRouter.post(
  "/:id/view",
  optionalVerifyJwt,
  loadOptionalActiveUser,
  validate({ params: listingIdParamSchema }),
  asyncHandler(handleRecordListingView)
);

export const sellerListingsRouter = Router();

sellerListingsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("seller"),
  requireApprovedSeller
);

sellerListingsRouter.get(
  "/",
  validate({ query: sellerListingListQuerySchema }),
  asyncHandler(handleListSellerListings)
);

sellerListingsRouter.post(
  "/",
  validate({ body: createListingSchema }),
  asyncHandler(handleCreateListing)
);

sellerListingsRouter.patch(
  "/:id",
  validate({ params: listingIdParamSchema, body: updateListingSchema }),
  asyncHandler(handleUpdateSellerListing)
);

sellerListingsRouter.patch(
  "/:id/status",
  validate({ params: listingIdParamSchema, body: updateListingStatusSchema }),
  asyncHandler(handleUpdateSellerListingStatus)
);

sellerListingsRouter.delete(
  "/:id",
  validate({ params: listingIdParamSchema }),
  asyncHandler(handleDeleteSellerListing)
);

export const adminListingsRouter = Router();

adminListingsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminListingsRouter.get(
  "/",
  validate({ query: adminListingListQuerySchema }),
  asyncHandler(handleListAdminListings)
);

adminListingsRouter.patch(
  "/:id/moderate",
  validate({ params: listingIdParamSchema, body: moderateListingSchema }),
  asyncHandler(handleModerateListing)
);

adminListingsRouter.patch(
  "/:id/feature",
  validate({ params: listingIdParamSchema, body: featureListingSchema }),
  asyncHandler(handleFeatureListing)
);

adminListingsRouter.delete(
  "/:id",
  validate({ params: listingIdParamSchema, body: adminDeleteListingSchema }),
  asyncHandler(handleDeleteAdminListing)
);
