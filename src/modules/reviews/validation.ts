import { z } from "zod";

export const testimonialsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(12, "Limit must be at most 12")
    .default(6),
});

export type TestimonialsQuery = z.infer<typeof testimonialsQuerySchema>;
