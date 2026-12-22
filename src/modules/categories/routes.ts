import { Router } from "express";
import {
  loadActiveUser,
  loadOptionalActiveUser,
  optionalVerifyJwt,
  verifyTokenSubject,
} from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleCreateCategory,
  handleDeleteCategory,
  handleGetCategory,
  handleListCategories,
  handleUpdateCategory,
} from "./controller.js";
import {
  categoryIdParamSchema,
  categoryListQuerySchema,
  categorySlugParamSchema,
  createCategorySchema,
  updateCategorySchema,
} from "./validation.js";

export const categoriesRouter = Router();

categoriesRouter.get(
  "/",
  optionalVerifyJwt,
  loadOptionalActiveUser,
  validate({ query: categoryListQuerySchema }),
  asyncHandler(handleListCategories)
);

categoriesRouter.get(
  "/:slug",
  validate({ params: categorySlugParamSchema }),
  asyncHandler(handleGetCategory)
);

export const adminCategoriesRouter = Router();

adminCategoriesRouter.use(verifyJwt, verifyTokenSubject, loadActiveUser, requireRole("admin"));

adminCategoriesRouter.post(
  "/",
  validate({ body: createCategorySchema }),
  asyncHandler(handleCreateCategory)
);

adminCategoriesRouter.patch(
  "/:id",
  validate({ params: categoryIdParamSchema, body: updateCategorySchema }),
  asyncHandler(handleUpdateCategory)
);

adminCategoriesRouter.delete(
  "/:id",
  validate({ params: categoryIdParamSchema }),
  asyncHandler(handleDeleteCategory)
);
