import { z } from "zod";
import {
  ESCROW_STATUSES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from "../../shared/constants/index.js";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const pageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(50, "Limit must be at most 50")
  .default(20);

const optionalTrimmedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional();

export const orderIdParamSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid order id"),
});

export type OrderIdParam = z.infer<typeof orderIdParamSchema>;

export const myOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  page: pageSchema,
  limit: pageLimitSchema,
});

export type MyOrdersQuery = z.infer<typeof myOrdersQuerySchema>;

export const shipOrderSchema = z.object({
  courierName: optionalTrimmedText(100, "Courier name"),
  trackingNumber: optionalTrimmedText(100, "Tracking number"),
});

export type ShipOrderInput = z.infer<typeof shipOrderSchema>;

export const refundRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Please provide a reason for the refund request")
    .max(1000, "Reason must be at most 1000 characters"),
});

export type RefundRequestInput = z.infer<typeof refundRequestSchema>;

const optionalQueryDate = z
  .string()
  .trim()
  .min(1, "Date cannot be empty")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date")
  .transform((value) => new Date(value))
  .optional();

export const adminOrderListQuerySchema = z
  .object({
    search: optionalTrimmedText(100, "Search"),
    status: z.enum(ORDER_STATUSES).optional(),
    paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
    escrowStatus: z.enum(ESCROW_STATUSES).optional(),
    from: optionalQueryDate,
    to: optionalQueryDate,
    page: pageSchema,
    limit: pageLimitSchema,
  })
  .superRefine((value, ctx) => {
    if (value.from && value.to && value.from.getTime() > value.to.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "The end date must be after the start date",
      });
    }
  });

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const adminOrderOverrideSchema = z.object({
  action: z.enum(["complete", "refund"]),
  reason: z
    .string()
    .trim()
    .min(1, "A reason is required for the manual override")
    .max(500, "Reason must be at most 500 characters"),
});

export type AdminOrderOverrideInput = z.infer<typeof adminOrderOverrideSchema>;

export const adminRefundDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  adminNote: optionalTrimmedText(500, "Admin note"),
});

export type AdminRefundDecisionInput = z.infer<typeof adminRefundDecisionSchema>;
