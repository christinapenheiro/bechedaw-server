import type { ClientSession, Filter, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type {
  NotificationDocument,
  NotificationInput,
  NotificationRecord,
} from "./types.js";

function notificationsCollection() {
  return getDb().collection<NotificationDocument>(COLLECTIONS.NOTIFICATIONS);
}

/**
 * Persistent in-app notification writer. All notification creation goes
 * through this helper (optionally inside a caller's transaction).
 */
export async function createNotification(
  input: NotificationInput,
  session?: ClientSession
): Promise<void> {
  const document: NotificationDocument = {
    ...input,
    isRead: false,
    readAt: null,
    createdAt: new Date(),
  };

  await notificationsCollection().insertOne(
    document,
    session ? { session } : undefined
  );
}

/**
 * Sends the same notification to every admin account.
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
    readAt: null,
    createdAt: now,
  }));

  await notificationsCollection().insertMany(
    documents,
    session ? { session } : undefined
  );
}

export interface NotificationListResult {
  records: NotificationRecord[];
  total: number;
}

export async function findNotifications(
  recipientId: ObjectId,
  isRead: boolean | undefined,
  skip: number,
  limit: number
): Promise<NotificationListResult> {
  const filter: Filter<NotificationDocument> = { recipientId };
  if (isRead !== undefined) filter.isRead = isRead;

  const collection = notificationsCollection();
  const [total, records] = await Promise.all([
    collection.countDocuments(filter),
    collection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
  ]);

  return { records, total };
}

export async function countUnreadNotifications(
  recipientId: ObjectId
): Promise<number> {
  return notificationsCollection().countDocuments({
    recipientId,
    isRead: { $ne: true },
  });
}

export async function findNotificationForRecipient(
  id: ObjectId,
  recipientId: ObjectId
): Promise<NotificationRecord | null> {
  return notificationsCollection().findOne({ _id: id, recipientId });
}

export async function markNotificationRead(
  id: ObjectId,
  recipientId: ObjectId,
  now: Date
): Promise<NotificationRecord | null> {
  return notificationsCollection().findOneAndUpdate(
    { _id: id, recipientId },
    { $set: { isRead: true, readAt: now } },
    { returnDocument: "after" }
  );
}

export async function markAllNotificationsRead(
  recipientId: ObjectId,
  now: Date
): Promise<number> {
  const result = await notificationsCollection().updateMany(
    { recipientId, isRead: { $ne: true } },
    { $set: { isRead: true, readAt: now } }
  );
  return result.modifiedCount;
}
