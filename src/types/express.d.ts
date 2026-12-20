import type { AccessTokenClaims, AuthenticatedUser } from "./auth.js";

declare global {
  namespace Express {
    interface Request {
      auth?: AccessTokenClaims;
      user?: AuthenticatedUser;
    }
  }
}

export {};
