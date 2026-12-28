import { z } from "zod";
import type { AnalyticsMonths } from "./types.js";

export const analyticsMonthsQuerySchema = z.object({
  months: z
    .enum(["6", "12"], { message: "months must be 6 or 12" })
    .default("6"),
});

export type AnalyticsMonthsQuery = z.infer<typeof analyticsMonthsQuerySchema>;

export function parseAnalyticsMonths(query: AnalyticsMonthsQuery): AnalyticsMonths {
  return query.months === "12" ? 12 : 6;
}
