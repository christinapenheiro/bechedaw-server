import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins/jwt";
import type { Db, MongoClient } from "mongodb";
import { env } from "../config/env.js";
import { COLLECTIONS } from "../config/indexes.js";
import { SELLER_STATUSES } from "../shared/constants/index.js";

const ROLE_VALUES = new Set<string>(["user", "seller"]);
const isHttpsDeployment = env.BACKEND_URL.startsWith("https://");

interface SignUpValidationError {
  field: string;
  message: string;
}

function validateSignUpBody(body: Record<string, unknown>): SignUpValidationError[] {
  const errors: SignUpValidationError[] = [];

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    errors.push({ field: "name", message: "Name is required" });
  } else if (name.length > 100) {
    errors.push({ field: "name", message: "Name must be at most 100 characters" });
  }

  const password = body.password;
  if (typeof password !== "string" || password.length === 0) {
    errors.push({ field: "password", message: "Password is required" });
  } else if (password.length < 8) {
    errors.push({ field: "password", message: "Password must be at least 8 characters" });
  } else if (password.length > 128) {
    errors.push({ field: "password", message: "Password must be at most 128 characters" });
  } else if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.push({
      field: "password",
      message: "Password must include at least one uppercase letter, one lowercase letter, and one number",
    });
  }

  return errors;
}

/**
 * Creates the Better Auth instance backed by MongoDB.
 *
 * The `user` collection is shared with the application domain model. Better Auth
 * manages `session`, `account`, `verification` and `jwks` collections itself.
 */
export function createAuth(db: Db, client: MongoClient) {
  return betterAuth({
    appName: "Bechedaw",
    baseURL: env.BACKEND_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.FRONTEND_URL],
    database: mongodbAdapter(db, {
      client,
      transaction: env.MONGODB_TRANSACTIONS,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        // Production client and API are deployed on separate HTTPS origins,
        // so session cookies must be SameSite=None; Secure to be sent on
        // cross-site fetch requests. Local HTTP development stays Lax.
        sameSite: isHttpsDeployment ? "none" : "lax",
        secure: isHttpsDeployment,
      },
    },
    rateLimit: {
      enabled: true,
      window: 10,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 10, max: 5 },
        "/sign-up/email": { window: 10, max: 5 },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: true,
        },
        sellerStatus: {
          type: "string",
          required: false,
          defaultValue: null,
          input: false,
        },
        phone: {
          type: "string",
          required: false,
          input: false,
        },
        address: {
          type: "string",
          required: false,
          input: false,
        },
        businessName: {
          type: "string",
          required: false,
          input: false,
        },
        businessDescription: {
          type: "string",
          required: false,
          input: false,
        },
        isBanned: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        isSuspended: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        ratingAverage: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
        },
        ratingCount: {
          type: "number",
          required: false,
          defaultValue: 0,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const requestedRole = typeof user.role === "string" ? user.role : "user";
            if (!ROLE_VALUES.has(requestedRole)) {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                message:
                  requestedRole === "admin"
                    ? "Admin accounts cannot be self-registered."
                    : "Role must be either 'user' or 'seller'.",
                code: "DISALLOWED_ROLE",
              });
            }

            const normalizedName = typeof user.name === "string" ? user.name.trim() : user.name;
            const sellerStatus =
              requestedRole === "seller" ? SELLER_STATUSES[0] : null;

            return {
              data: {
                ...user,
                name: normalizedName,
                role: requestedRole,
                sellerStatus,
                isBanned: false,
                isSuspended: false,
                ratingAverage: 0,
                ratingCount: 0,
                wishlist: [],
              } as Record<string, unknown>,
            };
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const body =
            ctx.body && typeof ctx.body === "object"
              ? (ctx.body as Record<string, unknown>)
              : {};

          if (body.role !== undefined) {
            if (typeof body.role !== "string" || !ROLE_VALUES.has(body.role)) {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                message:
                  body.role === "admin"
                    ? "Admin accounts cannot be self-registered."
                    : "Role must be either 'user' or 'seller'.",
                code: "DISALLOWED_ROLE",
              });
            }
          }

          const errors = validateSignUpBody(body);
          if (errors.length > 0) {
            throw new APIError("BAD_REQUEST", {
              message: errors[0]!.message,
              code: "VALIDATION_ERROR",
              details: errors,
            });
          }
          return;
        }

        if (ctx.path === "/sign-in/email") {
          const body =
            ctx.body && typeof ctx.body === "object"
              ? (ctx.body as Record<string, unknown>)
              : {};
          const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
          if (!email) return;

          const user = await db.collection(COLLECTIONS.USERS).findOne(
            { email },
            { projection: { isBanned: 1 } }
          );
          if (user?.isBanned === true) {
            throw new APIError("FORBIDDEN", {
              message: "Your account has been banned. Please contact support.",
              code: "ACCOUNT_BANNED",
            });
          }
        }
      }),
    },
    plugins: [
      jwt({
        jwt: {
          issuer: env.BACKEND_URL,
          audience: env.BACKEND_URL,
          expirationTime: "1h",
          definePayload: ({ user }) => {
            const role = typeof user.role === "string" ? user.role : "user";
            const sellerStatus = typeof user.sellerStatus === "string" ? user.sellerStatus : null;
            return { role, sellerStatus };
          },
        },
        jwks: {
          keyPairConfig: { alg: "EdDSA" },
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
