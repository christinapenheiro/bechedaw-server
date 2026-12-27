import { z } from "zod";
import { MAX_FILE_BYTES, SELLER_STATUSES } from "../../shared/constants/index.js";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
const DOCUMENT_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
const STORAGE_KEY_PATTERN = /^(image:(jpg|png)|raw:pdf):[A-Za-z0-9/_-]+(\.[a-z0-9]+)?$/;

export const nidDocumentMetaSchema = z.strictObject({
  storageKey: z
    .string()
    .trim()
    .min(10, "Document reference is invalid")
    .max(300, "Document reference is too long")
    .regex(STORAGE_KEY_PATTERN, "Document reference is invalid"),
  mimeType: z.enum(DOCUMENT_MIME_TYPES, {
    message: "Document must be a JPEG, PNG, or PDF file",
  }),
  sizeBytes: z
    .number()
    .int("Document size is invalid")
    .positive("Document size is invalid")
    .max(MAX_FILE_BYTES, "Document must be 5 MB or smaller"),
});

export const createSellerApplicationSchema = z.strictObject({
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(100, "Business name must be at most 100 characters"),
  businessDescription: z
    .string()
    .trim()
    .min(10, "Business description must be at least 10 characters")
    .max(1000, "Business description must be at most 1000 characters"),
  nidOrDocument: nidDocumentMetaSchema,
});

export type CreateSellerApplicationInput = z.infer<typeof createSellerApplicationSchema>;

export const reviewSellerApplicationSchema = z
  .strictObject({
    decision: z.enum(["approved", "rejected"], {
      message: "Decision must be approved or rejected",
    }),
    rejectionReason: z
      .string()
      .trim()
      .min(3, "Rejection reason must be at least 3 characters")
      .max(500, "Rejection reason must be at most 500 characters")
      .optional(),
  })
  .superRefine((data, context) => {
    if (data.decision === "rejected" && !data.rejectionReason) {
      context.addIssue({
        code: "custom",
        path: ["rejectionReason"],
        message: "A rejection reason is required when rejecting an application",
      });
    }
  });

export type ReviewSellerApplicationInput = z.infer<typeof reviewSellerApplicationSchema>;

export const sellerApplicationIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid application id"),
});

export type SellerApplicationIdParam = z.infer<typeof sellerApplicationIdParamSchema>;

export const sellerApplicationListQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES, {
    message: "Status must be pending, approved, or rejected",
  }).optional(),
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type SellerApplicationListQuery = z.infer<
  typeof sellerApplicationListQuerySchema
>;

const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
const pageLimitSchema = z.coerce
  .number()
  .int()
  .min(1, "Limit must be at least 1")
  .max(50, "Limit must be at most 50")
  .default(20);

const optionalTrimmedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional();

export const adminSellerListQuerySchema = z.object({
  sellerStatus: z
    .enum(SELLER_STATUSES, {
      message: "Seller status must be pending, approved, or rejected",
    })
    .optional(),
  search: optionalTrimmedText(100, "Search"),
  isSuspended: z
    .enum(["true", "false"], {
      message: "isSuspended must be true or false",
    })
    .transform((value) => value === "true")
    .optional(),
  page: pageSchema,
  limit: pageLimitSchema,
});

export type AdminSellerListQuery = z.infer<typeof adminSellerListQuerySchema>;

export const sellerAccountIdParamSchema = z.object({
  id: z.string().trim().regex(OBJECT_ID_PATTERN, "Invalid seller id"),
});

export type SellerAccountIdParam = z.infer<typeof sellerAccountIdParamSchema>;

export const suspendSellerSchema = z.strictObject({
  isSuspended: z.boolean({ message: "isSuspended must be a boolean" }),
  reason: z
    .string()
    .trim()
    .min(1, "Reason cannot be empty")
    .max(300, "Reason must be at most 300 characters")
    .optional(),
});

export type SuspendSellerInput = z.infer<typeof suspendSellerSchema>;
