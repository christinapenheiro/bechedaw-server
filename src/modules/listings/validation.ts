import { z } from "zod";
import {
  LISTING_APPROVAL_STATUSES,
  LISTING_CONDITIONS,
  LISTING_STATUSES,
  MAX_LISTING_IMAGES,
} from "../../shared/constants/index.js";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const titleSchema = z
  .string()
  .trim()
  .min(3, "Title must be at least 3 characters")
  .max(120, "Title must be at most 120 characters");

const descriptionSchema = z
  .string()
  .trim()
  .min(10, "Description must be at least 10 characters")
  .max(3000, "Description must be at most 3000 characters");

const imagesSchema = z
  .array(
    z
      .string()
      .trim()
      .url("Each image must be a valid URL")
      .max(500, "Image URL is too long")
  )
  .min(1, "At least one product image is required")
  .max(MAX_LISTING_IMAGES, `A listing can have at most ${MAX_LISTING_IMAGES} images`);

const priceSchema = z
  .number({ message: "Price must be a number" })
  .finite("Price must be a valid amount")
  .positive("Price must be greater than 0 BDT")
  .max(100_000_000, "Price is too large");

const categoryIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_PATTERN, "Invalid category id");

const conditionSchema = z.enum(LISTING_CONDITIONS, {
  message: "Condition must be new, like-new, used, or refurbished",
});

const locationSchema = z.strictObject({
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(100, "City must be at most 100 characters"),
  area: z
    .string()
    .trim()
    .min(1, "Area cannot be empty")
    .max(100, "Area must be at most 100 characters")
    .optional(),
});

const quantitySchema = z
  .number({ message: "Quantity must be a number" })
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(10_000, "Quantity is too large");

export const createListingSchema = z.strictObject({
  title: titleSchema,
  description: descriptionSchema,
  images: imagesSchema,
  price: priceSchema,
  categoryId: categoryIdSchema,
  condition: conditionSchema,
  location: locationSchema,
  quantity: quantitySchema.optional().default(1),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;

export const updateListingSchema = z
  .strictObject({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    images: imagesSchema.optional(),
    price: priceSchema.optional(),
    categoryId: categoryIdSchema.optional(),
    condition: conditionSchema.optional(),
    location: locationSchema.optional(),
    quantity: quantitySchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateListingInput = z.infer<typeof updateListingSchema>;

export const updateListingStatusSchema = z.strictObject({
  status: z.enum(LISTING_STATUSES, {
    message: "Status must be active, pending, or sold",
  }),
});

export type UpdateListingStatusInput = z.infer<typeof updateListingStatusSchema>;

export const listingIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid listing id"),
});

export type ListingIdParam = z.infer<typeof listingIdParamSchema>;

export const publicListingListQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(1, "Search text cannot be empty")
      .max(100, "Search text is too long")
      .optional(),
    category: z
      .string()
      .trim()
      .min(1, "Category cannot be empty")
      .max(100, "Category is too long")
      .optional(),
    minPrice: z.coerce.number().finite("Minimum price is invalid").min(0, "Minimum price cannot be negative").optional(),
    maxPrice: z.coerce.number().finite("Maximum price is invalid").min(0, "Maximum price cannot be negative").optional(),
    condition: conditionSchema.optional(),
    city: z
      .string()
      .trim()
      .min(1, "City cannot be empty")
      .max(100, "City is too long")
      .optional(),
    sort: z
      .enum(["newest", "price_asc", "price_desc", "popular"], {
        message: "Sort must be newest, price_asc, price_desc, or popular",
      })
      .default("newest"),
    page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1, "Limit must be at least 1")
      .max(48, "Limit must be at most 48")
      .default(12),
  })
  .superRefine((data, context) => {
    if (
      data.minPrice !== undefined &&
      data.maxPrice !== undefined &&
      data.minPrice > data.maxPrice
    ) {
      context.addIssue({
        code: "custom",
        path: ["minPrice"],
        message: "Minimum price cannot be greater than maximum price",
      });
    }
  });

export type PublicListingListQuery = z.infer<typeof publicListingListQuerySchema>;

export const featuredListingsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(20, "Limit must be at most 20")
    .default(8),
});

export type FeaturedListingsQuery = z.infer<typeof featuredListingsQuerySchema>;

export const sellerListingListQuerySchema = z.object({
  approvalStatus: z
    .enum(LISTING_APPROVAL_STATUSES, {
      message: "Approval status must be pending, approved, or rejected",
    })
    .optional(),
  status: z
    .enum(LISTING_STATUSES, {
      message: "Status must be active, pending, or sold",
    })
    .optional(),
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type SellerListingListQuery = z.infer<typeof sellerListingListQuerySchema>;

export const adminListingListQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, "Search text cannot be empty")
    .max(100, "Search text is too long")
    .optional(),
  approvalStatus: z
    .enum(LISTING_APPROVAL_STATUSES, {
      message: "Approval status must be pending, approved, or rejected",
    })
    .optional(),
  status: z
    .enum(LISTING_STATUSES, {
      message: "Status must be active, pending, or sold",
    })
    .optional(),
  isFeatured: z
    .enum(["true", "false"], { message: "isFeatured must be true or false" })
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .default(20),
});

export type AdminListingListQuery = z.infer<typeof adminListingListQuerySchema>;

export const moderateListingSchema = z
  .strictObject({
    approvalStatus: z.enum(["approved", "rejected"], {
      message: "Approval status must be approved or rejected",
    }),
    rejectionReason: z
      .string()
      .trim()
      .min(3, "Rejection reason must be at least 3 characters")
      .max(500, "Rejection reason must be at most 500 characters")
      .optional(),
  })
  .superRefine((data, context) => {
    if (data.approvalStatus === "rejected" && !data.rejectionReason) {
      context.addIssue({
        code: "custom",
        path: ["rejectionReason"],
        message: "A rejection reason is required when rejecting a listing",
      });
    }
  });

export type ModerateListingInput = z.infer<typeof moderateListingSchema>;

export const featureListingSchema = z.strictObject({
  isFeatured: z.boolean({ message: "isFeatured must be true or false" }),
});

export type FeatureListingInput = z.infer<typeof featureListingSchema>;

export const adminDeleteListingSchema = z
  .strictObject({
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason must be at most 500 characters")
      .optional(),
  })
  .default({});

export type AdminDeleteListingInput = z.infer<typeof adminDeleteListingSchema>;
