import { Db, MongoClient } from "mongodb";
import { env } from "./env.js";

let client: MongoClient | null = null;
let database: Db | null = null;

export async function connectToDatabase(): Promise<{ client: MongoClient; db: Db }> {
  if (client && database) {
    return { client, db: database };
  }

  client = new MongoClient(env.MONGODB_URI);
  await client.connect();
  database = client.db(env.MONGODB_DB_NAME);

  console.log(`Connected to MongoDB database: ${env.MONGODB_DB_NAME}`);
  return { client, db: database };
}

export function getDb(): Db {
  if (!database) {
    throw new Error("Database not initialized. Call connectToDatabase() first.");
  }
  return database;
}

export function getMongoClient(): MongoClient {
  if (!client) {
    throw new Error("MongoClient not initialized. Call connectToDatabase() first.");
  }
  return client;
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    database = null;
  }
}
