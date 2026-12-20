import { createApp } from "./app.js";
import { createAuth } from "./auth/betterAuth.js";
import { closeDatabase, connectToDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./config/indexes.js";

async function bootstrap(): Promise<void> {
  const { client, db } = await connectToDatabase();
  await ensureIndexes(db);

  const auth = createAuth(db, client);
  const app = createApp(auth);
  const server = app.listen(env.PORT, () => {
    console.log(`Bechedaw API server running on ${env.BACKEND_URL} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
