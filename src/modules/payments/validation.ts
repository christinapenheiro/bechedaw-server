import { z } from "zod";
import { PAYMENT_STATUSES } from "../../shared/constants/index.js";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;
const BD_PHONE_PATTERN = /^(?:\+?880|0)1[3-9]\d{8}$/;

const shippingAddressSchema = z.object({
  recipientName: z
    .string()
    .trim()
    .min(2, "Recipient name must be at least 2 characters")
    .max(100, "Recipient name must be at most 100 characters"),
  phone: z
    .string()
    .trim()
    .regex(BD_PHONE_PATTERN, "Enter a valid Bangladeshi mobile number (e.g. 01700000000)"),
  address: z
    .string()
    .trim()
    .min(5, "Delivery address must be at least 5 characters")
    .max(300, "Delivery address must be at most 300 characters"),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(100, "City must be at most 100 characters"),
});

/**
 * Only `listingId` and `shippingAddress` are accepted. Any client-supplied
 * price/amount fields are stripped by Zod and ignored: checkout always reads
 * the authoritative price from the listing document.
 */
export const initiateCheckoutSchema = z.object({
  listingId: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid listing id"),
  shippingAddress: shippingAddressSchema,
});

export type InitiateCheckoutInput = z.infer<typeof initiateCheckoutSchema>;
export type ShippingAddressInput = z.infer<typeof shippingAddressSchema>;

const gatewayAmountSchema = z.union([
  z.string().trim().min(1, "Amount is required"),
  z.number().finite("Amount must be a valid number"),
]);

export const sslcommerzSuccessSchema = z.object({
  tran_id: z.string().trim().min(1, "Transaction id is required").max(120),
  val_id: z.string().trim().min(1, "Validation id is required").max(120),
  status: z.string().trim().min(1, "Status is required").max(60),
  amount: gatewayAmountSchema,
});

export type SslcommerzSuccessInput = z.infer<typeof sslcommerzSuccessSchema>;
export type SslcommerzIpnInput = SslcommerzSuccessInput;

export const sslcommerzIpnSchema = sslcommerzSuccessSchema;

export const sslcommerzFailSchema = z.object({
  tran_id: z.string().trim().min(1, "Transaction id is required").max(120),
  error: z.string().trim().max(1000).optional(),
});

export type SslcommerzFailInput = z.infer<typeof sslcommerzFailSchema>;

export const sslcommerzCancelSchema = z.object({
  tran_id: z.string().trim().min(1, "Transaction id is required").max(120),
});

export type SslcommerzCancelInput = z.infer<typeof sslcommerzCancelSchema>;

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const pageLimitSchema = z.coerce
  .number()
  .int()
  .min(1, "Limit must be at least 1")
  .max(50, "Limit must be at most 50")
  .default(20);

export const myPaymentHistoryQuerySchema = z.object({
  role: z.enum(["buyer", "seller"], {
    message: "Role must be buyer or seller",
  }),
  page: pageSchema,
  limit: pageLimitSchema,
});

export type MyPaymentHistoryQuery = z.infer<
  typeof myPaymentHistoryQuerySchema
>;

const optionalQueryDate = z
  .string()
  .trim()
  .min(1, "Date cannot be empty")
  .refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date")
  .transform((value) => new Date(value))
  .optional();

export const adminTransactionsQuerySchema = z
  .object({
    status: z.enum(PAYMENT_STATUSES).optional(),
    search: z
      .string()
      .trim()
      .max(100, "Search must be at most 100 characters")
      .optional(),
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

export type AdminTransactionsQuery = z.infer<
  typeof adminTransactionsQuerySchema
>;
