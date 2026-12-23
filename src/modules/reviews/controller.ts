import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response.js";
import { listTestimonialReviews } from "./service.js";
import type { TestimonialsQuery } from "./validation.js";

export async function handleListTestimonials(
  req: Request,
  res: Response
): Promise<Response> {
  const query = req.query as unknown as TestimonialsQuery;
  const reviews = await listTestimonialReviews(query);
  return sendSuccess(res, reviews, "Testimonials retrieved successfully");
}
