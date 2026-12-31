import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/**
 * Normalizes a configured base URL by trimming whitespace and removing
 * trailing slashes. Browser `Origin` headers never include a trailing slash,
 * and Better Auth's trusted-origin check compares origins exactly.
 */
export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform(normalizeBaseUrl),
  BACKEND_URL: z
    .string()
    .url()
    .default("http://localhost:5000")
    .transform(normalizeBaseUrl),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  MONGODB_DB_NAME: z.string().min(1).default("bechedaw"),
  // MongoDB transactions require a replica set (Atlas or local rs). Set to "false" for standalone local MongoDB.
  MONGODB_TRANSACTIONS: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  BETTER_AUTH_SECRET: z.string().min(16, "BETTER_AUTH_SECRET must be at least 16 characters"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_IS_LIVE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default(DEFAULT_GEMINI_MODEL),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SUPPORT_EMAIL: z.string().email().default("support@bechedaw.com"),
  EMAIL_FROM: z.string().default("Bechedaw <noreply@bechedaw.com>"),
  PLATFORM_COMMISSION_RATE: z.coerce.number().min(0).max(1).default(0),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Environment validation failed. Check .env against .env.example.");
}

export const env = parsed.data;
