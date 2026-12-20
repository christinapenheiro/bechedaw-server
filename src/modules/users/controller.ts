import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  addWishlistItem,
  getOwnProfile,
  getWishlist,
  removeWishlistItem,
  updateOwnProfile,
} from "./service.js";
import type {
  ListingIdParam,
  UpdateProfileInput,
  WishlistQuery,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleGetMe(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const profile = await getOwnProfile(user.id);
  return sendSuccess(res, profile, "Profile retrieved successfully");
}

export async function handleUpdateMe(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const updated = await updateOwnProfile(user, req.body as UpdateProfileInput);
  return sendSuccess(res, updated, "Profile updated successfully");
}

export async function handleGetWishlist(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const page = await getWishlist(user.id, req.query as unknown as WishlistQuery);
  return sendSuccess(res, page.items, "Wishlist retrieved successfully", 200, page.meta);
}

export async function handleAddWishlistItem(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const { listingId } = req.params as unknown as ListingIdParam;
  const result = await addWishlistItem(user.id, listingId);
  return sendSuccess(res, result, "Listing added to wishlist");
}

export async function handleRemoveWishlistItem(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { listingId } = req.params as unknown as ListingIdParam;
  const result = await removeWishlistItem(user.id, listingId);
  return sendSuccess(res, result, "Listing removed from wishlist");
}
