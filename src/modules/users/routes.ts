import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleAddWishlistItem,
  handleBanUser,
  handleGetAdminUser,
  handleGetMe,
  handleGetWishlist,
  handleListAdminUsers,
  handlePromoteUser,
  handleRemoveWishlistItem,
  handleUpdateMe,
} from "./controller.js";
import {
  adminUserIdParamSchema,
  adminUsersQuerySchema,
  banUserSchema,
  listingIdParamSchema,
  promoteSellerSchema,
  updateProfileSchema,
  wishlistQuerySchema,
} from "./validation.js";

export const usersRouter = Router();

usersRouter.use(verifyJwt, verifyTokenSubject, loadActiveUser);

usersRouter.get(
  "/me",
  requireRole("user", "seller", "admin"),
  asyncHandler(handleGetMe)
);

usersRouter.patch(
  "/me",
  requireRole("user", "seller", "admin"),
  validate({ body: updateProfileSchema }),
  asyncHandler(handleUpdateMe)
);

usersRouter.get(
  "/me/wishlist",
  requireRole("user", "seller"),
  validate({ query: wishlistQuerySchema }),
  asyncHandler(handleGetWishlist)
);

usersRouter.post(
  "/me/wishlist/:listingId",
  requireRole("user", "seller"),
  validate({ params: listingIdParamSchema }),
  asyncHandler(handleAddWishlistItem)
);

usersRouter.delete(
  "/me/wishlist/:listingId",
  requireRole("user", "seller"),
  validate({ params: listingIdParamSchema }),
  asyncHandler(handleRemoveWishlistItem)
);

export const adminUsersRouter = Router();

adminUsersRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminUsersRouter.get(
  "/",
  validate({ query: adminUsersQuerySchema }),
  asyncHandler(handleListAdminUsers)
);

adminUsersRouter.get(
  "/:id",
  validate({ params: adminUserIdParamSchema }),
  asyncHandler(handleGetAdminUser)
);

adminUsersRouter.patch(
  "/:id/ban",
  validate({ params: adminUserIdParamSchema, body: banUserSchema }),
  asyncHandler(handleBanUser)
);

adminUsersRouter.post(
  "/:id/promote-seller",
  validate({ params: adminUserIdParamSchema, body: promoteSellerSchema }),
  asyncHandler(handlePromoteUser)
);
