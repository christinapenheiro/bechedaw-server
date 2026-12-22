import type { ClientSession } from "mongodb";
import { env } from "../config/env.js";
import { getMongoClient } from "../config/db.js";

/**
 * Runs a multi-document mutation inside a MongoDB transaction when the
 * deployment supports transactions (Atlas or a local replica set).
 * Standalone local MongoDB deployments can opt out with MONGODB_TRANSACTIONS=false.
 */
export async function withOptionalTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  if (!env.MONGODB_TRANSACTIONS) {
    return work();
  }

  const client = getMongoClient();
  const session = client.startSession();

  try {
    let result: T | undefined;
    let completed = false;

    await session.withTransaction(async () => {
      result = await work(session);
      completed = true;
    });

    if (!completed) {
      throw new Error("Transaction did not complete.");
    }

    return result as T;
  } finally {
    await session.endSession();
  }
}
