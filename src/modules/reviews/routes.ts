import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleListTestimonials } from "./controller.js";
import { testimonialsQuerySchema } from "./validation.js";

export const reviewsRouter = Router();

reviewsRouter.get(
  "/testimonials",
  validate({ query: testimonialsQuerySchema }),
  asyncHandler(handleListTestimonials)
);
