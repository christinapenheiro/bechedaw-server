import { z } from "zod";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

export const updateProfileSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1, "Name cannot be empty")
      .max(100, "Name must be at most 100 characters")
      .optional(),
    phone: z
      .string()
      .trim()
      .min(6, "Phone number is too short")
      .max(30, "Phone number is too long")
      .optional(),
    address: z
      .string()
      .trim()
      .min(1, "Address cannot be empty")
      .max(200, "Address must be at most 200 characters")
      .optional(),
    profileImage: z
      .url("Profile image must be a valid URL")
      .max(500, "Profile image URL is too long")
      .optional(),
    businessName: z
      .string()
      .trim()
      .min(1, "Business name cannot be empty")
      .max(100, "Business name must be at most 100 characters")
      .optional(),
    businessDescription: z
      .string()
      .trim()
      .max(1000, "Business description must be at most 1000 characters")
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const wishlistQuerySchema = z.object({
  page: z.coerce.number().int().min(1, "Page must be at least 1").default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .default(12),
});

export type WishlistQuery = z.infer<typeof wishlistQuerySchema>;

export const listingIdParamSchema = z.object({
  listingId: z.string().regex(OBJECT_ID_PATTERN, "Invalid listing id"),
});

export type ListingIdParam = z.infer<typeof listingIdParamSchema>;
