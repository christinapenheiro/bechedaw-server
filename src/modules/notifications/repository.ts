import type { ClientSession, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";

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

export interface NotificationInput {
  recipientId: ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: "order" | "listing" | "sellerApplication" | "payment";
  entityId?: ObjectId;
}

interface NotificationDocument extends NotificationInput {
  isRead: boolean;
  createdAt: Date;
}

/**
 * Persistent in-app notification writer used by M2 seller onboarding.
 * The notification list/read APIs and UI are delivered in M7.
 */
export async function createNotification(
  input: NotificationInput,
  session?: ClientSession
): Promise<void> {
  const document: NotificationDocument = {
    ...input,
    isRead: false,
    createdAt: new Date(),
  };

  await getDb()
    .collection<NotificationDocument>(COLLECTIONS.NOTIFICATIONS)
    .insertOne(document, session ? { session } : undefined);
}

/**
 * Sends the same notification to every admin account.
 * Used when a seller application enters the review queue.
 */
export async function notifyAllAdmins(
  input: Omit<NotificationInput, "recipientId">,
  session?: ClientSession
): Promise<void> {
  const admins = await getDb()
    .collection(COLLECTIONS.USERS)
    .find({ role: "admin" }, { projection: { _id: 1 }, session })
    .toArray();

  if (admins.length === 0) return;

  const now = new Date();
  const documents: NotificationDocument[] = admins.map((admin) => ({
    ...input,
    recipientId: admin._id,
    isRead: false,
    createdAt: now,
  }));

  await getDb()
    .collection<NotificationDocument>(COLLECTIONS.NOTIFICATIONS)
    .insertMany(documents, session ? { session } : undefined);
}
