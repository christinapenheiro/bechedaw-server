import cors from "cors";
import express, { Express } from "express";
import helmet from "helmet";
import { toNodeHandler } from "better-auth/node";
import type { Auth } from "./auth/betterAuth.js";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { contactRouter } from "./modules/contact/routes.js";
import { usersRouter } from "./modules/users/routes.js";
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
  app.use("/api/v1/contact", contactRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
