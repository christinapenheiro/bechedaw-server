import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { slugify } from "../../utils/slug.js";
import {
  countListingsForCategory,
  deleteCategory,
  findCategories,
  findCategoryById,
  findCategoryByName,
  findCategoryBySlug,
  findCategoryBySlugExcluding,
  insertCategory,
  updateCategory,
  type CategoryPatch,
} from "./repository.js";
import type { CategoryDto, CategoryRecord } from "./types.js";
import type {
  CategoryListQuery,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./validation.js";

export function toCategoryDto(record: CategoryRecord): CategoryDto {
  return {
    id: record._id.toHexString(),
    name: record.name,
    slug: record.slug,
    description: record.description,
    image: record.image,
    isActive: Boolean(record.isActive),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function listCategories(
  query: CategoryListQuery,
  user?: AuthenticatedUser
): Promise<CategoryDto[]> {
  if (query.includeInactive && user?.role !== "admin") {
    throw new ApiError(
      403,
      "Only administrators can view inactive categories.",
      "FORBIDDEN"
    );
  }

  const records = await findCategories(query.includeInactive);
  return records.map(toCategoryDto);
}

export async function getCategoryBySlug(slug: string): Promise<CategoryDto> {
  const record = await findCategoryBySlug(slug);
  if (!record) {
    throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
  }
  return toCategoryDto(record);
}

function ensureSlug(name: string): string {
  const slug = slugify(name);
  if (!slug) {
    throw new ApiError(
      400,
      "Category name must contain at least one letter or number.",
      "INVALID_CATEGORY_NAME"
    );
  }
  return slug;
}

export async function createCategory(input: CreateCategoryInput): Promise<CategoryDto> {
  const name = input.name.trim();
  const existingName = await findCategoryByName(name);
  if (existingName) {
    throw new ApiError(
      409,
      "A category with this name already exists.",
      "CATEGORY_EXISTS"
    );
  }

  const slug = ensureSlug(name);
  const existingSlug = await findCategoryBySlugExcluding(slug);
  if (existingSlug) {
    throw new ApiError(
      409,
      "A category with a similar name already exists.",
      "CATEGORY_EXISTS"
    );
  }

  const now = new Date();
  const record = await insertCategory({
    name,
    slug,
    description: input.description.trim(),
    image: input.image.trim(),
    isActive: input.isActive,
    createdAt: now,
    updatedAt: now,
  });

  return toCategoryDto(record);
}

export async function updateCategoryById(
  id: string,
  input: UpdateCategoryInput
): Promise<CategoryDto> {
  const existing = await findCategoryById(id);
  if (!existing) {
    throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
  }

  const patch: CategoryPatch = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    const duplicate = await findCategoryByName(name, id);
    if (duplicate) {
      throw new ApiError(
        409,
        "A category with this name already exists.",
        "CATEGORY_EXISTS"
      );
    }

    const slug = ensureSlug(name);
    const duplicateSlug = await findCategoryBySlugExcluding(slug, id);
    if (duplicateSlug) {
      throw new ApiError(
        409,
        "A category with a similar name already exists.",
        "CATEGORY_EXISTS"
      );
    }

    patch.name = name;
    patch.slug = slug;
  }

  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.image !== undefined) patch.image = input.image.trim();
  if (input.isActive !== undefined) patch.isActive = input.isActive;

  const updated = await updateCategory(id, patch);
  if (!updated) {
    throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
  }
  return toCategoryDto(updated);
}

export async function deleteCategoryById(id: string): Promise<{ deletedId: string }> {
  const existing = await findCategoryById(id);
  if (!existing) {
    throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
  }

  const listingCount = await countListingsForCategory(id);
  if (listingCount > 0) {
    throw new ApiError(
      409,
      "This category has listings attached and cannot be deleted. Deactivate it instead.",
      "CATEGORY_IN_USE"
    );
  }

  await deleteCategory(id);
  return { deletedId: id };
}
