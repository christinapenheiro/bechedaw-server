import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response.js";
import {
  createCategory,
  deleteCategoryById,
  getCategoryBySlug,
  listCategories,
  updateCategoryById,
} from "./service.js";
import type {
  CategoryIdParam,
  CategoryListQuery,
  CategorySlugParam,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./validation.js";

export async function handleListCategories(
  req: Request,
  res: Response
): Promise<Response> {
  const categories = await listCategories(
    req.query as unknown as CategoryListQuery,
    req.user
  );
  return sendSuccess(res, categories, "Categories retrieved successfully");
}

export async function handleGetCategory(
  req: Request,
  res: Response
): Promise<Response> {
  const { slug } = req.params as unknown as CategorySlugParam;
  const category = await getCategoryBySlug(slug);
  return sendSuccess(res, category, "Category retrieved successfully");
}

export async function handleCreateCategory(
  req: Request,
  res: Response
): Promise<Response> {
  const category = await createCategory(req.body as CreateCategoryInput);
  return sendSuccess(res, category, "Category created successfully", 201);
}

export async function handleUpdateCategory(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as CategoryIdParam;
  const category = await updateCategoryById(id, req.body as UpdateCategoryInput);
  return sendSuccess(res, category, "Category updated successfully");
}

export async function handleDeleteCategory(
  req: Request,
  res: Response
): Promise<Response> {
  const { id } = req.params as unknown as CategoryIdParam;
  const result = await deleteCategoryById(id);
  return sendSuccess(res, result, "Category deleted successfully");
}
