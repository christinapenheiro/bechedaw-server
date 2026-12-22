import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";

export const contactRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req: Request, _res: Response, next: NextFunction) => {
    next(
      new ApiError(
        429,
        "Too many contact requests. Please try again later.",
        "RATE_LIMITED"
      )
    );
  },
});

export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req: Request, _res: Response, next: NextFunction) => {
    next(
      new ApiError(
        429,
        "Too many uploads. Please try again later.",
        "RATE_LIMITED"
      )
    );
  },
});
