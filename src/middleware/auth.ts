import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ObjectId } from "mongodb";
import { findUserById } from "../modules/users/repository.js";
import type { AuthenticatedUser } from "../types/auth.js";
import { ApiError } from "../utils/ApiError.js";
import { verifyJwt } from "./verifyJwt.js";

/**
 * Rejects any authenticated request whose token subject is empty or malformed.
 */
export function verifyTokenSubject(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth?.sub || !ObjectId.isValid(req.auth.sub)) {
    next(new ApiError(401, "Invalid or expired access token.", "UNAUTHORIZED"));
    return;
  }
  next();
}

/**
 * Loads the live user record on every protected request so bans, suspensions
 * and role/sellerStatus changes take effect immediately (not from JWT claims).
 */
export async function loadActiveUser(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.auth?.sub) {
      next(new ApiError(401, "Authentication required.", "UNAUTHORIZED"));
      return;
    }

    const record = await findUserById(req.auth.sub);
    if (!record) {
      next(new ApiError(401, "Account no longer exists.", "UNAUTHORIZED"));
      return;
    }

    if (record.isBanned) {
      next(new ApiError(403, "Your account has been banned.", "ACCOUNT_BANNED"));
      return;
    }

    const authenticatedUser: AuthenticatedUser = {
      id: record._id.toHexString(),
      name: record.name,
      email: record.email,
      role: record.role,
      sellerStatus: record.sellerStatus ?? null,
      isBanned: Boolean(record.isBanned),
      isSuspended: Boolean(record.isSuspended),
    };

    req.user = authenticatedUser;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Verifies a bearer token when one is supplied, but allows anonymous access.
 * Invalid tokens still fail with 401 so callers cannot silently downgrade.
 */
export const optionalVerifyJwt: RequestHandler = (req, res, next) => {
  if (!req.headers.authorization) {
    next();
    return;
  }
  verifyJwt(req, res, next);
};

/**
 * Companion to optionalVerifyJwt: loads the live user only when a token was
 * supplied and verified.
 */
export async function loadOptionalActiveUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    next();
    return;
  }
  return loadActiveUser(req, res, next);
}
