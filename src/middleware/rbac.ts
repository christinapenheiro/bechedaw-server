import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Role } from "../shared/constants/index.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Role-based access control using the live user loaded by `loadActiveUser`.
 */
export function requireRole(...allowedRoles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required.", "UNAUTHORIZED"));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission to perform this action.", "FORBIDDEN"));
      return;
    }

    next();
  };
}

/**
 * Restricts access to approved, non-suspended sellers.
 * Pending/rejected sellers are blocked (FR-007); suspended sellers are blocked.
 */
export function requireApprovedSeller(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new ApiError(401, "Authentication required.", "UNAUTHORIZED"));
    return;
  }

  if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
    next(
      new ApiError(
        403,
        "Only approved sellers can perform this action.",
        "SELLER_NOT_APPROVED"
      )
    );
    return;
  }

  if (req.user.isSuspended) {
    next(new ApiError(403, "Your seller account has been suspended.", "SELLER_SUSPENDED"));
    return;
  }

  next();
}
