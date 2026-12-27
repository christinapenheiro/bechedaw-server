import {
  type ClientSession,
  type Filter,
  ObjectId,
  type UpdateFilter,
} from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { OrderDocument, OrderRecord } from "../payments/types.js";

function ordersCollection() {
  return getDb().collection<OrderDocument>(COLLECTIONS.ORDERS);
}

export interface OrderPartyUserRecord {
  _id: ObjectId;
  name: string;
  businessName?: string | null;
  ratingAverage?: number;
  ratingCount?: number;
}

export interface OrderListResult {
  records: OrderRecord[];
  total: number;
}

export async function findOrderById(
  id: ObjectId,
  session?: ClientSession
): Promise<OrderRecord | null> {
  return ordersCollection().findOne(
    { _id: id },
    session ? { session } : undefined
  );
}

export async function findOrdersByIds(
  ids: ObjectId[],
  session?: ClientSession
): Promise<OrderRecord[]> {
  if (ids.length === 0) return [];
  return ordersCollection()
    .find(
      { _id: { $in: ids } },
      session ? { session } : undefined
    )
    .toArray();
}

export async function findOrders(
  filter: Filter<OrderDocument>,
  skip: number,
  limit: number
): Promise<OrderListResult> {
  const collection = ordersCollection();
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

export async function updateOrder(
  filter: Filter<OrderDocument>,
  update: UpdateFilter<OrderDocument>,
  session?: ClientSession
): Promise<OrderRecord | null> {
  return ordersCollection().findOneAndUpdate(filter, update, {
    returnDocument: "after",
    ...(session ? { session } : {}),
  });
}

export async function findOrderPartiesByIds(
  ids: ObjectId[],
  session?: ClientSession
): Promise<OrderPartyUserRecord[]> {
  if (ids.length === 0) return [];
  return getDb()
    .collection<OrderPartyUserRecord>(COLLECTIONS.USERS)
    .find(
      { _id: { $in: ids } },
      {
        projection: {
          name: 1,
          businessName: 1,
          ratingAverage: 1,
          ratingCount: 1,
        },
        ...(session ? { session } : {}),
      }
    )
    .toArray();
}

/**
 * Finds users by display name or email for Admin order search. Returns only
 * ids so private account fields never leak through order responses.
 */
export async function findUserIdsMatchingSearch(
  pattern: RegExp
): Promise<ObjectId[]> {
  const users = await getDb()
    .collection<{ _id: ObjectId }>(COLLECTIONS.USERS)
    .find(
      { $or: [{ name: { $regex: pattern } }, { email: { $regex: pattern } }] },
      { projection: { _id: 1 } }
    )
    .limit(50)
    .toArray();
  return users.map((user) => user._id);
}
