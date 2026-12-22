import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  adminDeleteListing,
  createListing,
  deleteSellerListing,
  featureListing,
  getPublicListingDetail,
  listAdminListings,
  listFeaturedListings,
  listPublicListings,
  listSellerListings,
  moderateListing,
  recordListingView,
  updateSellerListing,
  updateSellerListingStatus,
} from "./service.js";
import type {
  AdminDeleteListingInput,
  AdminListingListQuery,
  CreateListingInput,
  FeatureListingInput,
  FeaturedListingsQuery,
  ListingIdParam,
  ModerateListingInput,
  PublicListingListQuery,
  SellerListingListQuery,
  UpdateListingInput,
  UpdateListingStatusInput,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleListPublicListings(
  req: Request,
  res: Response
): Promise<Response> {
  const query = req.query as unknown as PublicListingListQuery;
  const result = await listPublicListings(query);
  return sendSuccess(res, result.items, "Listings retrieved successfully", 200, result.meta);
}

export async function handleListFeaturedListings(
  req: Request,
  res: Response
): Promise<Response> {
  const query = req.query as unknown as FeaturedListingsQuery;
  const listings = await listFeaturedListings(query);
  return sendSuccess(res, listings, "Featured listings retrieved successfully");
}

export async function handleGetPublicListing(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ListingIdParam;
  const detail = await getPublicListingDetail(id, req.user);
  return sendSuccess(res, detail, "Listing retrieved successfully");
}

export async function handleRecordListingView(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ListingIdParam;
  const sessionHeader = req.header("x-view-session");
  const result = await recordListingView(id, req.user, {
    sessionHeader,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  return sendSuccess(res, result, "Listing view recorded successfully");
}

export async function handleListSellerListings(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const query = req.query as unknown as SellerListingListQuery;
  const result = await listSellerListings(user, query);
  return sendSuccess(res, result.items, "Seller listings retrieved successfully", 200, result.meta);
}

export async function handleCreateListing(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const listing = await createListing(user, req.body as CreateListingInput);
  return sendSuccess(res, listing, "Listing created and submitted for review", 201);
}

export async function handleUpdateSellerListing(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as ListingIdParam;
  const listing = await updateSellerListing(user, id, req.body as UpdateListingInput);
  return sendSuccess(res, listing, "Listing updated successfully");
}

export async function handleUpdateSellerListingStatus(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as ListingIdParam;
  const result = await updateSellerListingStatus(
    user,
    id,
    req.body as UpdateListingStatusInput
  );
  return sendSuccess(res, result, "Listing status updated successfully");
}

export async function handleDeleteSellerListing(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as ListingIdParam;
  const result = await deleteSellerListing(user, id);
  return sendSuccess(res, result, "Listing deleted successfully");
}

export async function handleListAdminListings(
  req: Request,
  res: Response
): Promise<Response> {
  const query = req.query as unknown as AdminListingListQuery;
  const result = await listAdminListings(query);
  return sendSuccess(res, result.items, "Listings retrieved successfully", 200, result.meta);
}

export async function handleModerateListing(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ListingIdParam;
  const listing = await moderateListing(id, req.body as ModerateListingInput);
  return sendSuccess(res, listing, "Listing moderation decision saved");
}

export async function handleFeatureListing(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ListingIdParam;
  const result = await featureListing(id, req.body as FeatureListingInput);
  return sendSuccess(res, result, "Listing featured status updated");
}

export async function handleDeleteAdminListing(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as ListingIdParam;
  const result = await adminDeleteListing(id, req.body as AdminDeleteListingInput);
  return sendSuccess(res, result, "Listing removed successfully");
}
