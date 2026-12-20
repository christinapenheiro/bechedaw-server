import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env.js";
import type { AccessTokenClaims } from "../types/auth.js";
import { ApiError } from "../utils/ApiError.js";

export type { AccessTokenClaims };

export type TokenVerifier = (token: string) => Promise<AccessTokenClaims>;

export interface TokenVerifierConfig {
  issuer: string;
  audience: string;
  getKey: JWTVerifyGetKey;
  algorithms?: string[];
}

const OBJECT_ID_HEX = /^[a-f0-9]{24}$/i;
const ALLOWED_ALGORITHMS = ["EdDSA"];

export function createTokenVerifier(config: TokenVerifierConfig): TokenVerifier {
  return async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, config.getKey, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: config.algorithms ?? ALLOWED_ALGORITHMS,
      });

      if (typeof payload.sub !== "string" || !OBJECT_ID_HEX.test(payload.sub)) {
        throw new Error("Invalid subject claim");
      }

      return payload as AccessTokenClaims;
    } catch {
      throw new ApiError(401, "Invalid or expired access token.", "UNAUTHORIZED");
    }
  };
}

export function createVerifyJwtMiddleware(verify: TokenVerifier): RequestHandler {
  return async function verifyJwtMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    const authorization = req.headers.authorization;
    if (!authorization || !authorization.startsWith("Bearer ")) {
      next(new ApiError(401, "Authentication required.", "UNAUTHORIZED"));
      return;
    }

    const token = authorization.slice("Bearer ".length).trim();
    if (!token) {
      next(new ApiError(401, "Authentication required.", "UNAUTHORIZED"));
      return;
    }

    try {
      req.auth = await verify(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}

let defaultVerifier: TokenVerifier | null = null;

function getDefaultVerifier(): TokenVerifier {
  if (!defaultVerifier) {
    const remoteJwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.BACKEND_URL));
    defaultVerifier = createTokenVerifier({
      issuer: env.BACKEND_URL,
      audience: env.BACKEND_URL,
      getKey: remoteJwks,
    });
  }
  return defaultVerifier;
}

export const verifyJwt: RequestHandler = (req, res, next) => {
  const middleware = createVerifyJwtMiddleware((token) => getDefaultVerifier()(token));
  return middleware(req, res, next);
};
