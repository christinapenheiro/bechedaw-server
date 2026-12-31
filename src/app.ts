import "./types/express.js";
import cors from "cors";
import express, { Express } from "express";
import helmet from "helmet";
import { toNodeHandler } from "better-auth/node";
import { createAuth, type Auth } from "./auth/betterAuth.js";
import { connectToDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureIndexes } from "./config/indexes.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { aiRouter } from "./modules/ai/routes.js";
import {
  adminAnalyticsRouter,
  analyticsRouter,
} from "./modules/analytics/routes.js";
import {
  adminCategoriesRouter,
  categoriesRouter,
} from "./modules/categories/routes.js";
import { contactRouter } from "./modules/contact/routes.js";
import {
  adminListingsRouter,
  listingsRouter,
  sellerListingsRouter,
} from "./modules/listings/routes.js";
import { notificationsRouter } from "./modules/notifications/routes.js";
import {
  adminSellerApplicationsRouter,
  adminSellersRouter,
  sellerApplicationsRouter,
} from "./modules/sellers/routes.js";
import { adminOrdersRouter, ordersRouter } from "./modules/orders/routes.js";
import { adminTransactionsRouter, paymentsRouter } from "./modules/payments/routes.js";
import {
  adminReviewsRouter,
  reviewsRouter,
} from "./modules/reviews/routes.js";
import { uploadsRouter } from "./modules/uploads/routes.js";
import { adminUsersRouter, usersRouter } from "./modules/users/routes.js";
import { sendSuccess } from "./utils/response.js";

export function createApp(auth: Auth): Express {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: [env.FRONTEND_URL],
      credentials: true,
    })
  );

  // Better Auth must be mounted BEFORE express.json() because it reads the raw request stream.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.get("/", (_req, res) => {
    sendSuccess(
      res,
      {
        service: "bechedaw-server",
        status: "ok",
        environment: env.NODE_ENV,
        health: "/health",
      },
      "Bechedaw API is running"
    );
  });

  app.get("/health", (_req, res) => {
    sendSuccess(
      res,
      {
        service: "bechedaw-server",
        status: "ok",
        environment: env.NODE_ENV,
        currency: "BDT",
        timestamp: new Date().toISOString(),
      },
      "Service is healthy"
    );
  });

  // API v1 module routers
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/admin/users", adminUsersRouter);
  app.use("/api/v1/notifications", notificationsRouter);
  app.use("/api/v1/contact", contactRouter);
  app.use("/api/v1/uploads", uploadsRouter);
  app.use("/api/v1/seller-applications", sellerApplicationsRouter);
  app.use("/api/v1/admin/seller-applications", adminSellerApplicationsRouter);
  app.use("/api/v1/admin/sellers", adminSellersRouter);
  app.use("/api/v1/admin/categories", adminCategoriesRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/listings", listingsRouter);
  app.use("/api/v1/seller/listings", sellerListingsRouter);
  app.use("/api/v1/admin/listings", adminListingsRouter);
  app.use("/api/v1/reviews", reviewsRouter);
  app.use("/api/v1/admin/reviews", adminReviewsRouter);
  app.use("/api/v1/orders", ordersRouter);
  app.use("/api/v1/admin/orders", adminOrdersRouter);
  app.use("/api/v1/payments", paymentsRouter);
  app.use("/api/v1/admin/transactions", adminTransactionsRouter);
  app.use("/api/v1/ai", aiRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/admin/analytics", adminAnalyticsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

let runtimeAppPromise: Promise<Express> | null = null;

async function initializeRuntimeApp(): Promise<Express> {
  const { client, db } = await connectToDatabase();
  await ensureIndexes(db);
  const auth = createAuth(db, client);
  return createApp(auth);
}

/**
 * Lazily initializes the database, indexes, Better Auth, and Express app once
 * per server instance. Used by the default export for serverless platforms
 * (such as Vercel) that cannot run `app.listen()` at module load time.
 */
export function getRuntimeApp(): Promise<Express> {
  if (!runtimeAppPromise) {
    runtimeAppPromise = initializeRuntimeApp().catch((error: unknown) => {
      runtimeAppPromise = null;
      throw error;
    });
  }
  return runtimeAppPromise;
}

// Vercel detects `src/app.ts` as the Express entry file and requires a default
// export that is callable (or a server). Delegate lazily so the process does
// not require a long-lived listener or eager database connection on import.
const app = express();

app.use((req, res, next) => {
  void getRuntimeApp()
    .then((runtimeApp) => runtimeApp(req, res, next))
    .catch(next);
});

export default app;
