import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  listMyNotifications,
  markAllMyNotificationsRead,
  markMyNotificationRead,
} from "./service.js";
import type {
  NotificationIdParam,
  NotificationsQuery,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleListNotifications(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const page = await listMyNotifications(
    user,
    req.query as unknown as NotificationsQuery
  );
  return sendSuccess(
    res,
    { items: page.items, unreadCount: page.unreadCount },
    "Notifications retrieved successfully",
    200,
    page.meta
  );
}

export async function handleMarkNotificationRead(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as NotificationIdParam;
  const result = await markMyNotificationRead(user, id);
  return sendSuccess(res, result, "Notification marked as read");
}

export async function handleMarkAllNotificationsRead(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await markAllMyNotificationsRead(user);
  return sendSuccess(res, result, "Notifications marked as read");
}
