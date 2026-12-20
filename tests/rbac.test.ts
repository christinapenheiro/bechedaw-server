import type { NextFunction, Request, RequestHandler, Response } from "express";
import { describe, expect, it } from "vitest";
import { requireApprovedSeller, requireRole } from "../src/middleware/rbac.js";
import type { AuthenticatedUser } from "../src/types/auth.js";
import { ApiError } from "../src/utils/ApiError.js";

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: "507f1f77bcf86cd799439011",
    name: "Test User",
    email: "test@example.com",
    role: "user",
    sellerStatus: null,
    isBanned: false,
    isSuspended: false,
    ...overrides,
  };
}

function runMiddleware(middleware: RequestHandler, user?: AuthenticatedUser) {
  const req = { user } as Request;
  let nextError: unknown;
  let nextCalled = false;
  const next: NextFunction = (error?: unknown) => {
    nextCalled = true;
    nextError = error;
  };

  middleware(req, {} as Response, next);

  return { nextCalled, nextError };
}

describe("requireRole", () => {
  it("returns 401 when the live user is missing", () => {
    const result = runMiddleware(requireRole("user"));

    expect(result.nextError).toBeInstanceOf(ApiError);
    expect((result.nextError as ApiError).statusCode).toBe(401);
    expect((result.nextError as ApiError).code).toBe("UNAUTHORIZED");
  });

  it("allows a user whose live role is in the allowed list", () => {
    const result = runMiddleware(requireRole("user", "seller"), makeUser({ role: "seller" }));

    expect(result.nextCalled).toBe(true);
    expect(result.nextError).toBeUndefined();
  });

  it("returns 403 FORBIDDEN for a disallowed live role", () => {
    const result = runMiddleware(requireRole("user", "seller"), makeUser({ role: "admin" }));

    expect(result.nextError).toBeInstanceOf(ApiError);
    expect((result.nextError as ApiError).statusCode).toBe(403);
    expect((result.nextError as ApiError).code).toBe("FORBIDDEN");
  });
});

describe("requireApprovedSeller", () => {
  it("allows an approved, non-suspended seller", () => {
    const result = runMiddleware(
      requireApprovedSeller,
      makeUser({ role: "seller", sellerStatus: "approved" })
    );

    expect(result.nextCalled).toBe(true);
    expect(result.nextError).toBeUndefined();
  });

  it("blocks pending and rejected sellers", () => {
    for (const sellerStatus of ["pending", "rejected"] as const) {
      const result = runMiddleware(
        requireApprovedSeller,
        makeUser({ role: "seller", sellerStatus })
      );

      expect(result.nextError).toMatchObject({ statusCode: 403, code: "SELLER_NOT_APPROVED" });
    }
  });

  it("blocks buyers and admins", () => {
    for (const role of ["user", "admin"] as const) {
      const result = runMiddleware(requireApprovedSeller, makeUser({ role }));

      expect(result.nextError).toMatchObject({ statusCode: 403, code: "SELLER_NOT_APPROVED" });
    }
  });

  it("blocks suspended approved sellers", () => {
    const result = runMiddleware(
      requireApprovedSeller,
      makeUser({ role: "seller", sellerStatus: "approved", isSuspended: true })
    );

    expect(result.nextError).toMatchObject({ statusCode: 403, code: "SELLER_SUSPENDED" });
  });

  it("returns 401 when the live user is missing", () => {
    const result = runMiddleware(requireApprovedSeller);

    expect(result.nextError).toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });
  });
});
