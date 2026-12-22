import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { CategoryDocument, CategoryRecord } from "./types.js";

export interface CategoryPatch {
  name?: string;
  slug?: string;
  description?: string;
  image?: string;
  isActive?: boolean;
}

function categoriesCollection() {
  return getDb().collection<CategoryDocument>(COLLECTIONS.CATEGORIES);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function findCategories(includeInactive: boolean): Promise<CategoryRecord[]> {
  const filter = includeInactive ? {} : { isActive: true };
  return categoriesCollection().find(filter).sort({ name: 1 }).toArray();
}

export async function findCategoryBySlug(slug: string): Promise<CategoryRecord | null> {
  return categoriesCollection().findOne({ slug, isActive: true });
}

export async function findCategoryById(id: string): Promise<CategoryRecord | null> {
  if (!ObjectId.isValid(id)) return null;
  return categoriesCollection().findOne({ _id: new ObjectId(id) });
}

export async function findCategoryByName(
  name: string,
  excludeId?: string
): Promise<CategoryRecord | null> {
  const filter: Record<string, unknown> = {
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
  };
  if (excludeId && ObjectId.isValid(excludeId)) {
    filter._id = { $ne: new ObjectId(excludeId) };
  }
  return categoriesCollection().findOne(filter);
}

export async function findCategoryBySlugExcluding(
  slug: string,
  excludeId?: string
): Promise<CategoryRecord | null> {
  const filter: Record<string, unknown> = { slug };
  if (excludeId && ObjectId.isValid(excludeId)) {
    filter._id = { $ne: new ObjectId(excludeId) };
  }
  return categoriesCollection().findOne(filter);
}

export async function insertCategory(
  document: CategoryDocument
): Promise<CategoryRecord> {
  const result = await categoriesCollection().insertOne(document);
  return { ...document, _id: result.insertedId };
}

export async function updateCategory(
  id: string,
  patch: CategoryPatch
): Promise<CategoryRecord | null> {
  const update = { ...patch, updatedAt: new Date() };
  return categoriesCollection().findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: update },
    { returnDocument: "after" }
  );
}

export async function deleteCategory(id: string): Promise<boolean> {
  const result = await categoriesCollection().deleteOne({ _id: new ObjectId(id) });
  return result.deletedCount === 1;
}

export async function countListingsForCategory(categoryId: string): Promise<number> {
  return getDb()
    .collection(COLLECTIONS.LISTINGS)
    .countDocuments({ categoryId: new ObjectId(categoryId) });
}
