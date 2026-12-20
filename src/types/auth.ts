import type { JWTPayload } from "jose";

export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  role?: string;
  sellerStatus?: string | null;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user" | "seller";
  sellerStatus: "pending" | "approved" | "rejected" | null;
  isBanned: boolean;
  isSuspended: boolean;
}
