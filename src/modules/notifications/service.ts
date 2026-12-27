import { ObjectId } from "mongodb";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaginationMeta } from "../../utils/response.js";
import {
  countUnreadNotifications,
  findNotifications,
  findNotificationForRecipient,
  markAllNotificationsRead,
  markNotificationRead,
} from "./repository.js";
import type { NotificationDto, NotificationRecord } from "./types.js";
import type { NotificationsQuery } from "./validation.js";

export function toNotificationDto(record: NotificationRecord): NotificationDto {
  return {
    id: record._id.toHexString(),
    type: record.type,
    title: record.title,
    message: record.message,
    entityType: record.entityType ?? null,
    entityId: record.entityId ? record.entityId.toHexString() : null,
    isRead: Boolean(record.isRead),
    readAt: record.readAt ?? null,
    createdAt: record.createdAt,
  };
}

export interface NotificationPage {
  items: NotificationDto[];
  unreadCount: number;
  meta: PaginationMeta;
}

export async function listMyNotifications(
  user: AuthenticatedUser,
  query: NotificationsQuery
): Promise<NotificationPage> {
  const recipientId = new ObjectId(user.id);
  const skip = (query.page - 1) * query.limit;
  const [{ records, total }, unreadCount] = await Promise.all([
    findNotifications(recipientId, query.isRead, skip, query.limit),
    countUnreadNotifications(recipientId),
  ]);

  return {
    items: records.map(toNotificationDto),
    unreadCount,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export async function markMyNotificationRead(
  user: AuthenticatedUser,
  notificationId: string
): Promise<{ _id: string; isRead: true }> {
  const id = new ObjectId(notificationId);
  const recipientId = new ObjectId(user.id);
  const existing = await findNotificationForRecipient(id, recipientId);
  if (!existing) {
    throw new ApiError(404, "Notification not found.", "NOTIFICATION_NOT_FOUND");
  }

  if (!existing.isRead || !existing.readAt) {
    const updated = await markNotificationRead(
      id,
      recipientId,
      existing.readAt ?? new Date()
    );
    if (!updated) {
      throw new ApiError(404, "Notification not found.", "NOTIFICATION_NOT_FOUND");
    }
  }

  return { _id: id.toHexString(), isRead: true };
}

export async function markAllMyNotificationsRead(
  user: AuthenticatedUser
): Promise<{ updatedCount: number }> {
  const updatedCount = await markAllNotificationsRead(
    new ObjectId(user.id),
    new Date()
  );
  return { updatedCount };
}
