import { Router } from "express";
import { contactRateLimiter } from "../../middleware/rateLimiter.js";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleContact } from "./controller.js";
import { contactSchema } from "./validation.js";

export const contactRouter = Router();

contactRouter.post(
  "/",
  contactRateLimiter,
  validate({ body: contactSchema }),
  asyncHandler(handleContact)
);
