import { z } from "zod";

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const nameSchema = z
  .string()
  .trim()
  .min(2, "Category name must be at least 2 characters")
  .max(60, "Category name must be at most 60 characters");

const descriptionSchema = z
  .string()
  .trim()
  .min(10, "Description must be at least 10 characters")
  .max(500, "Description must be at most 500 characters");

const imageSchema = z
  .url("Category image must be a valid URL")
  .max(500, "Category image URL is too long");

export const createCategorySchema = z.strictObject({
  name: nameSchema,
  description: descriptionSchema,
  image: imageSchema,
  isActive: z.boolean().optional().default(true),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .strictObject({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    image: imageSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const categoryIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, "Invalid category id"),
});

export type CategoryIdParam = z.infer<typeof categoryIdParamSchema>;

export const categorySlugParamSchema = z.object({
  slug: z.string().trim().min(1, "Category slug is required").max(80),
});

export type CategorySlugParam = z.infer<typeof categorySlugParamSchema>;

export const categoryListQuerySchema = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>;
