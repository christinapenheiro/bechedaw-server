import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { Auth } from "../src/auth/betterAuth.js";
import {
  notificationIdParamSchema,
  notificationsQuerySchema,
} from "../src/modules/notifications/validation.js";
import {
  adminTransactionsQuerySchema,
  myPaymentHistoryQuerySchema,
} from "../src/modules/payments/validation.js";
import {
  adminSellerListQuerySchema,
  sellerAccountIdParamSchema,
  suspendSellerSchema,
} from "../src/modules/sellers/validation.js";
import {
  adminUserIdParamSchema,
  adminUsersQuerySchema,
  banUserSchema,
  promoteSellerSchema,
} from "../src/modules/users/validation.js";

const USER_ID = "507f1f77bcf86cd799439031";

describe("M7 notification validation", () => {
  it("defaults pagination and parses isRead booleans", () => {
    expect(notificationsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(
      notificationsQuerySchema.parse({ isRead: "true", page: "2", limit: "50" })
    ).toEqual({ isRead: true, page: 2, limit: 50 });
    expect(notificationsQuerySchema.parse({ isRead: "false" }).isRead).toBe(false);

    expect(() => notificationsQuerySchema.parse({ isRead: "yes" })).toThrow();
    expect(() => notificationsQuerySchema.parse({ page: "0" })).toThrow();
    expect(() => notificationsQuerySchema.parse({ limit: "51" })).toThrow();
  });

  it("validates notification id params", () => {
    expect(notificationIdParamSchema.parse({ id: USER_ID })).toEqual({
      id: USER_ID,
    });
    expect(() => notificationIdParamSchema.parse({ id: "not-an-id" })).toThrow();
  });
});

describe("M7 admin users validation", () => {
  it("validates list filters and pagination", () => {
    expect(adminUsersQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    const parsed = adminUsersQuerySchema.parse({
      search: "  buyer@example.com ",
      isBanned: "true",
      page: "3",
      limit: "10",
    });
    expect(parsed).toEqual({
      search: "buyer@example.com",
      isBanned: true,
      page: 3,
      limit: 10,
    });
    expect(adminUsersQuerySchema.parse({ isBanned: "false" }).isBanned).toBe(false);
    expect(() => adminUsersQuerySchema.parse({ isBanned: "yes" })).toThrow();
    expect(() =>
      adminUsersQuerySchema.parse({ search: "x".repeat(101) })
    ).toThrow();
    expect(() => adminUsersQuerySchema.parse({ limit: "51" })).toThrow();
  });

  it("requires a boolean ban flag and trims optional reasons", () => {
    expect(banUserSchema.parse({ isBanned: true })).toEqual({ isBanned: true });
    expect(
      banUserSchema.parse({ isBanned: false, reason: "  Appeal approved  " })
    ).toEqual({ isBanned: false, reason: "Appeal approved" });
    expect(() => banUserSchema.parse({})).toThrow();
    expect(() => banUserSchema.parse({ isBanned: "true" })).toThrow();
    expect(() => banUserSchema.parse({ isBanned: true, reason: "   " })).toThrow();
    expect(() =>
      banUserSchema.parse({ isBanned: true, reason: "x".repeat(301) })
    ).toThrow();
    expect(() =>
      banUserSchema.parse({ isBanned: true, role: "seller" })
    ).toThrow();
  });

  it("validates promotion payloads and strips unknown fields", () => {
    expect(promoteSellerSchema.parse({})).toEqual({});
    expect(
      promoteSellerSchema.parse({
        businessName: "  Rahim Traders  ",
        businessDescription: "  Pre-owned electronics in Dhaka.  ",
      })
    ).toEqual({
      businessName: "Rahim Traders",
      businessDescription: "Pre-owned electronics in Dhaka.",
    });
    expect(() =>
      promoteSellerSchema.parse({ businessName: "A" })
    ).toThrow();
    expect(() =>
      promoteSellerSchema.parse({ businessName: "Valid", role: "admin" })
    ).toThrow();
  });

  it("validates admin user id params", () => {
    expect(adminUserIdParamSchema.parse({ id: USER_ID })).toEqual({
      id: USER_ID,
    });
    expect(() => adminUserIdParamSchema.parse({ id: "bad" })).toThrow();
  });
});

describe("M7 admin sellers validation", () => {
  it("validates seller list filters", () => {
    expect(adminSellerListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    const parsed = adminSellerListQuerySchema.parse({
      sellerStatus: "approved",
      search: "  Rahim ",
      isSuspended: "true",
      page: "2",
      limit: "50",
    });
    expect(parsed).toEqual({
      sellerStatus: "approved",
      search: "Rahim",
      isSuspended: true,
      page: 2,
      limit: 50,
    });
    expect(adminSellerListQuerySchema.parse({ isSuspended: "false" }).isSuspended).toBe(
      false
    );
    expect(() =>
      adminSellerListQuerySchema.parse({ sellerStatus: "banned" })
    ).toThrow();
    expect(() =>
      adminSellerListQuerySchema.parse({ isSuspended: "trueish" })
    ).toThrow();
    expect(() => adminSellerListQuerySchema.parse({ limit: "51" })).toThrow();
  });

  it("validates suspend payloads and seller id params", () => {
    expect(suspendSellerSchema.parse({ isSuspended: true })).toEqual({
      isSuspended: true,
    });
    expect(
      suspendSellerSchema.parse({
        isSuspended: false,
        reason: "  Verification completed  ",
      })
    ).toEqual({ isSuspended: false, reason: "Verification completed" });
    expect(() => suspendSellerSchema.parse({})).toThrow();
    expect(() =>
      suspendSellerSchema.parse({ isSuspended: true, reason: " " })
    ).toThrow();
    expect(() =>
      suspendSellerSchema.parse({ isSuspended: true, extra: "field" })
    ).toThrow();

    expect(sellerAccountIdParamSchema.parse({ id: USER_ID })).toEqual({
      id: USER_ID,
    });
    expect(() => sellerAccountIdParamSchema.parse({ id: "bad" })).toThrow();
  });
});

describe("M7 payment ledger validation", () => {
  it("requires a buyer or seller ledger scope and caps pagination", () => {
    expect(
      myPaymentHistoryQuerySchema.parse({ role: "buyer", page: "2", limit: "10" })
    ).toEqual({ role: "buyer", page: 2, limit: 10 });
    expect(myPaymentHistoryQuerySchema.parse({ role: "seller" })).toEqual({
      role: "seller",
      page: 1,
      limit: 20,
    });
    expect(() => myPaymentHistoryQuerySchema.parse({})).toThrow();
    expect(() =>
      myPaymentHistoryQuerySchema.parse({ role: "admin" })
    ).toThrow();
    expect(() =>
      myPaymentHistoryQuerySchema.parse({ role: "buyer", limit: "51" })
    ).toThrow();
  });

  it("validates admin transaction filters and date ordering", () => {
    expect(adminTransactionsQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
    });
    const parsed = adminTransactionsQuerySchema.parse({
      status: "refunded",
      search: "  BCH-2026 ",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
      page: "2",
      limit: "10",
    });
    expect(parsed.status).toBe("refunded");
    expect(parsed.search).toBe("BCH-2026");
    expect(parsed.from).toBeInstanceOf(Date);
    expect(parsed.to).toBeInstanceOf(Date);
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(10);

    expect(() =>
      adminTransactionsQuerySchema.parse({ status: "unknown" })
    ).toThrow();
    expect(() =>
      adminTransactionsQuerySchema.parse({ from: "not-a-date" })
    ).toThrow();
    expect(() =>
      adminTransactionsQuerySchema.parse({
        from: "2026-12-31T00:00:00.000Z",
        to: "2026-12-01T00:00:00.000Z",
      })
    ).toThrow();
  });
});

describe("M7 route authentication guards", () => {
  const app = createApp({ handler: async () => new Response() } as unknown as Auth);

  it("requires authentication on notifications, admin governance, and ledger routes", async () => {
    const routes: Array<[string, string]> = [
      ["get", "/api/v1/notifications"],
      ["patch", `/api/v1/notifications/${USER_ID}/read`],
      ["patch", "/api/v1/notifications/read-all"],
      ["get", "/api/v1/admin/users"],
      ["get", `/api/v1/admin/users/${USER_ID}`],
      ["patch", `/api/v1/admin/users/${USER_ID}/ban`],
      ["post", `/api/v1/admin/users/${USER_ID}/promote-seller`],
      ["get", "/api/v1/admin/sellers"],
      ["patch", `/api/v1/admin/sellers/${USER_ID}/suspend`],
      ["get", `/api/v1/admin/sellers/${USER_ID}/overview`],
      ["get", "/api/v1/payments/my-history?role=buyer"],
      ["get", "/api/v1/admin/transactions"],
    ];

    for (const [method, path] of routes) {
      const response = await (
        request(app) as unknown as Record<
          string,
          (url: string) => request.Test
        >
      )[method](path);
      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    }
  });
});
