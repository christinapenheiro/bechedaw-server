import type { ObjectId, WithId } from "mongodb";

export type NotificationType =
  | "seller_application"
  | "listing_moderation"
  | "order_placed"
  | "payment_success"
  | "order_shipped"
  | "delivery_confirmed"
  | "order_completed"
  | "refund_update"
  | "admin_action";

export type NotificationEntityType =
  | "order"
  | "listing"
  | "sellerApplication"
  | "payment";

export interface NotificationInput {
  recipientId: ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: NotificationEntityType;
  entityId?: ObjectId;
}

export interface NotificationDocument {
  recipientId: ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: NotificationEntityType;
  entityId?: ObjectId;
  isRead: boolean;
  readAt?: Date | null;
  createdAt: Date;
}

export type NotificationRecord = WithId<NotificationDocument>;

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType: NotificationEntityType | null;
  entityId: string | null;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}
