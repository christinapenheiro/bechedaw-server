import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import { storeNidDocument, storePublicImage } from "./service.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleUploadNid(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const document = await storeNidDocument(req.file, user);
  return sendSuccess(res, document, "Document uploaded successfully", 201);
}

export async function handleUploadImage(req: Request, res: Response): Promise<Response> {
  const user = requireUser(req);
  const image = await storePublicImage(req.file, user);
  return sendSuccess(res, image, "Image uploaded successfully", 201);
}
