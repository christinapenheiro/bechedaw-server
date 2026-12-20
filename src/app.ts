import cors from "cors";
import express, { Express } from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { sendSuccess } from "./utils/response.js";

export function createApp(): Express {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: [env.FRONTEND_URL],
      credentials: true,
    })
  );

  // NOTE: Better Auth handler (/api/auth/*) will be mounted BEFORE express.json() in M1 (BE-003).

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

  // API v1 module routers will be mounted here in M1–M8.

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
