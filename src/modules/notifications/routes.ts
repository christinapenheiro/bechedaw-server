import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleListNotifications,
  handleMarkAllNotificationsRead,
  handleMarkNotificationRead,
} from "./controller.js";
import {
  notificationIdParamSchema,
  notificationsQuerySchema,
} from "./validation.js";

export const notificationsRouter = Router();

notificationsRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("user", "seller", "admin")
);

notificationsRouter.get(
  "/",
  validate({ query: notificationsQuerySchema }),
  asyncHandler(handleListNotifications)
);

notificationsRouter.patch(
  "/read-all",
  asyncHandler(handleMarkAllNotificationsRead)
);

notificationsRouter.patch(
  "/:id/read",
  validate({ params: notificationIdParamSchema }),
  asyncHandler(handleMarkNotificationRead)
);
