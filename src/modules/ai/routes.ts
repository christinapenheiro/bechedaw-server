import { Router } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import {
  loadOptionalActiveUser,
  optionalVerifyJwt,
} from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { ApiError } from "../../utils/ApiError.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleAssistantChat } from "./controller.js";
import { assistantChatSchema } from "./validation.js";

const ASSISTANT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const ASSISTANT_RATE_LIMIT_MAX_REQUESTS = 20;

/**
 * Limits the assistant to 20 requests per minute per authenticated user, or
 * per IP address for anonymous visitors. Runs after optional auth so a
 * verified user is keyed by account id rather than shared IP.
 */
export const assistantRateLimiter = rateLimit({
  windowMs: ASSISTANT_RATE_LIMIT_WINDOW_MS,
  limit: ASSISTANT_RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => {
    if (req.user?.id) return `user:${req.user.id}`;
    return `ip:${ipKeyGenerator(req.ip ?? "127.0.0.1")}`;
  },
  handler: (_req, _res, next) => {
    next(
      new ApiError(
        429,
        "Too many assistant requests. Please wait a minute and try again.",
        "RATE_LIMITED"
      )
    );
  },
});

export const aiRouter = Router();

aiRouter.post(
  "/assistant",
  optionalVerifyJwt,
  loadOptionalActiveUser,
  assistantRateLimiter,
  validate({ body: assistantChatSchema }),
  asyncHandler(handleAssistantChat)
);
