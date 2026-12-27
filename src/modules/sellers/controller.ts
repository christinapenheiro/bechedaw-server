import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  getAdminSellerOverview,
  getMyApplications,
  getSellerDocumentSignedUrl,
  listAdminSellers,
  listSellerApplications,
  reviewSellerApplication,
  setSellerSuspension,
  submitSellerApplication,
} from "./service.js";
import type {
  AdminSellerListQuery,
  CreateSellerApplicationInput,
  ReviewSellerApplicationInput,
  SellerAccountIdParam,
  SellerApplicationIdParam,
  SellerApplicationListQuery,
  SuspendSellerInput,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleSubmitSellerApplication(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const application = await submitSellerApplication(
    user,
    req.body as CreateSellerApplicationInput
  );
  return sendSuccess(res, application, "Seller application submitted successfully", 201);
}

export async function handleGetMyApplications(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await getMyApplications(user.id);
  return sendSuccess(res, result, "Seller applications retrieved successfully");
}

export async function handleGetDocument(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as SellerApplicationIdParam;
  const result = await getSellerDocumentSignedUrl(user, id);
  return sendSuccess(res, result, "Document link generated successfully");
}

export async function handleListSellerApplications(
  req: Request,
  res: Response
): Promise<Response> {
  const page = await listSellerApplications(
    req.query as unknown as SellerApplicationListQuery
  );
  return sendSuccess(
    res,
    page.items,
    "Seller applications retrieved successfully",
    200,
    page.meta
  );
}

export async function handleReviewSellerApplication(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as SellerApplicationIdParam;
  const application = await reviewSellerApplication(
    user,
    id,
    req.body as ReviewSellerApplicationInput
  );
  return sendSuccess(res, application, "Seller application reviewed successfully");
}

export async function handleListAdminSellers(
  req: Request,
  res: Response
): Promise<Response> {
  const page = await listAdminSellers(
    req.query as unknown as AdminSellerListQuery
  );
  return sendSuccess(
    res,
    page.items,
    "Sellers retrieved successfully",
    200,
    page.meta
  );
}

export async function handleSuspendSeller(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as SellerAccountIdParam;
  const result = await setSellerSuspension(
    id,
    req.body as SuspendSellerInput
  );
  return sendSuccess(
    res,
    result,
    result.isSuspended
      ? "Seller suspended successfully"
      : "Seller suspension lifted successfully"
  );
}

export async function handleGetAdminSellerOverview(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as SellerAccountIdParam;
  const overview = await getAdminSellerOverview(id);
  return sendSuccess(res, overview, "Seller overview retrieved successfully");
}
