import { describe, expect, it } from "vitest";
import { parseSslcommerzRefundResponse } from "../src/config/sslcommerz.js";
import { computeDeliveryTransition } from "../src/modules/orders/transitions.js";
import {
  adminOrderListQuerySchema,
  adminOrderOverrideSchema,
  adminRefundDecisionSchema,
  myOrdersQuerySchema,
  refundRequestSchema,
  shipOrderSchema,
} from "../src/modules/orders/validation.js";
import { calculateRatingStats } from "../src/modules/reviews/service.js";
import {
  adminReviewsQuerySchema,
  createReviewSchema,
  myReviewsQuerySchema,
  sellerReviewsQuerySchema,
} from "../src/modules/reviews/validation.js";

const ORDER_ID = "507f1f77bcf86cd799439021";
const SELLER_ID = "507f1f77bcf86cd799439022";
const NOW = new Date("2026-12-27T10:00:00.000Z");

describe("M6 order validation", () => {
  it("defaults pagination and rejects unknown statuses or excessive limits", () => {
    expect(myOrdersQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(
      myOrdersQuerySchema.parse({ status: "delivered", page: "2", limit: "50" })
    ).toEqual({ status: "delivered", page: 2, limit: 50 });

    expect(() => myOrdersQuerySchema.parse({ status: "paid" })).toThrow();
    expect(() => myOrdersQuerySchema.parse({ page: "0" })).toThrow();
    expect(() => myOrdersQuerySchema.parse({ limit: "51" })).toThrow();
  });

  it("strips spoofed shipping fields and trims optional courier details", () => {
    const parsed = shipOrderSchema.parse({
      courierName: "  Pathao Courier  ",
      trackingNumber: " PTH-998811 ",
      status: "completed",
      sellerConfirmedDelivery: true,
    });

    expect(parsed).toEqual({
      courierName: "Pathao Courier",
      trackingNumber: "PTH-998811",
    });
    expect("status" in parsed).toBe(false);
    expect("sellerConfirmedDelivery" in parsed).toBe(false);
    expect(shipOrderSchema.parse({})).toEqual({});
  });

  it("requires a non-empty refund reason with a reasonable max length", () => {
    expect(refundRequestSchema.parse({ reason: "  Item arrived damaged  " })).toEqual({
      reason: "Item arrived damaged",
    });
    expect(() => refundRequestSchema.parse({ reason: "   " })).toThrow();
    expect(() => refundRequestSchema.parse({ reason: "x".repeat(1001) })).toThrow();
  });

  it("validates Admin order filters and date order", () => {
    const parsed = adminOrderListQuerySchema.parse({
      search: " BCH-2026 ",
      status: "delivered",
      paymentStatus: "paid",
      escrowStatus: "held",
      from: "2026-12-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
      page: "2",
      limit: "10",
    });

    expect(parsed.search).toBe("BCH-2026");
    expect(parsed.from).toBeInstanceOf(Date);
    expect(parsed.to).toBeInstanceOf(Date);
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(10);

    expect(() =>
      adminOrderListQuerySchema.parse({ status: "unknown" })
    ).toThrow();
    expect(() =>
      adminOrderListQuerySchema.parse({ paymentStatus: "refunded" })
    ).not.toThrow();
    expect(() =>
      adminOrderListQuerySchema.parse({ from: "not-a-date" })
    ).toThrow();
    expect(() =>
      adminOrderListQuerySchema.parse({
        from: "2026-12-31T00:00:00.000Z",
        to: "2026-12-01T00:00:00.000Z",
      })
    ).toThrow();
  });

  it("validates Admin override and refund decision payloads", () => {
    const override = adminOrderOverrideSchema.parse({
      action: "refund",
      reason: "  Buyer never received the item  ",
      adminId: "spoofed",
    });
    expect(override).toEqual({
      action: "refund",
      reason: "Buyer never received the item",
    });
    expect("adminId" in override).toBe(false);
    expect(() => adminOrderOverrideSchema.parse({ action: "complete" })).toThrow();
    expect(() =>
      adminOrderOverrideSchema.parse({ action: "approve", reason: "No" })
    ).toThrow();

    const decision = adminRefundDecisionSchema.parse({
      decision: "approved",
      adminNote: "  Verified with courier  ",
      status: "refunded",
    });
    expect(decision).toEqual({
      decision: "approved",
      adminNote: "Verified with courier",
    });
    expect(() =>
      adminRefundDecisionSchema.parse({ decision: "pending" })
    ).toThrow();
  });
});

describe("M6 dual delivery confirmation state machine", () => {
  const base = {
    status: "confirmed" as const,
    escrowStatus: "held" as const,
    sellerConfirmedDelivery: false,
    buyerConfirmedDelivery: false,
    sellerDeliveredAt: null,
    buyerDeliveredAt: null,
    escrowReleasedAt: null,
  };

  it("seller-first sets delivered and keeps escrow held, then buyer completes and releases escrow", () => {
    const first = computeDeliveryTransition(base, "seller", NOW);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.idempotent).toBe(false);
    expect(first.completed).toBe(false);
    expect(first.next).toMatchObject({
      status: "delivered",
      escrowStatus: "held",
      sellerConfirmedDelivery: true,
      buyerConfirmedDelivery: false,
      sellerDeliveredAt: NOW,
      escrowReleasedAt: null,
      updatedAt: NOW,
    });

    const repeatSeller = computeDeliveryTransition(
      { ...base, ...first.next },
      "seller",
      new Date("2026-12-27T11:00:00.000Z")
    );
    expect(repeatSeller.ok).toBe(true);
    if (repeatSeller.ok) {
      expect(repeatSeller.idempotent).toBe(true);
      expect(repeatSeller.next.status).toBe("delivered");
      expect(repeatSeller.next.escrowStatus).toBe("held");
    }

    const later = new Date("2026-12-27T12:00:00.000Z");
    const second = computeDeliveryTransition(
      { ...base, ...first.next },
      "buyer",
      later
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.completed).toBe(true);
    expect(second.next).toMatchObject({
      status: "completed",
      escrowStatus: "released",
      sellerConfirmedDelivery: true,
      buyerConfirmedDelivery: true,
      buyerDeliveredAt: later,
      escrowReleasedAt: later,
      updatedAt: later,
    });
  });

  it("buyer-first from shipped also yields delivered (held) then completed (released) when seller confirms", () => {
    const shipped = { ...base, status: "shipped" as const };
    const first = computeDeliveryTransition(shipped, "buyer", NOW);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.next).toMatchObject({
      status: "delivered",
      escrowStatus: "held",
      buyerConfirmedDelivery: true,
      sellerConfirmedDelivery: false,
      buyerDeliveredAt: NOW,
    });

    const later = new Date("2026-12-27T13:00:00.000Z");
    const second = computeDeliveryTransition(
      { ...base, ...first.next },
      "seller",
      later
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.completed).toBe(true);
    expect(second.next).toMatchObject({
      status: "completed",
      escrowStatus: "released",
      sellerConfirmedDelivery: true,
      buyerConfirmedDelivery: true,
      sellerDeliveredAt: later,
      escrowReleasedAt: later,
    });
  });

  it("blocks terminal states and treats repeated confirmation on completed orders idempotently", () => {
    const refunded = computeDeliveryTransition(
      { ...base, status: "refunded", escrowStatus: "refunded" },
      "buyer",
      NOW
    );
    expect(refunded).toEqual({ ok: false, reason: "invalid_state" });

    const cancelled = computeDeliveryTransition(
      { ...base, status: "cancelled" },
      "seller",
      NOW
    );
    expect(cancelled).toEqual({ ok: false, reason: "invalid_state" });

    const completedAgain = computeDeliveryTransition(
      {
        ...base,
        status: "completed",
        escrowStatus: "released",
        sellerConfirmedDelivery: true,
        buyerConfirmedDelivery: true,
      },
      "buyer",
      NOW
    );
    expect(completedAgain.ok).toBe(true);
    if (completedAgain.ok) {
      expect(completedAgain.idempotent).toBe(true);
      expect(completedAgain.completed).toBe(true);
      expect(completedAgain.next.updatedAt).toBe(NOW);
    }

    const completedWithoutFlag = computeDeliveryTransition(
      { ...base, status: "completed", escrowStatus: "released" },
      "buyer",
      NOW
    );
    expect(completedWithoutFlag).toEqual({
      ok: false,
      reason: "already_completed",
    });
  });
});

describe("M6 SSLCommerz refund verification", () => {
  it("accepts only a successful gateway response with a refund reference", () => {
    expect(
      parseSslcommerzRefundResponse({
        status: "success",
        refund_ref_id: "  REF-12345 ",
      })
    ).toEqual({ ok: true, refundRefId: "REF-12345" });

    expect(
      parseSslcommerzRefundResponse({
        status: "SUCCESS",
        refund_ref_id: "REF-99",
      })
    ).toEqual({ ok: true, refundRefId: "REF-99" });
  });

  it("rejects failed, malformed, or reference-less responses", () => {
    expect(
      parseSslcommerzRefundResponse({
        status: "failed",
        errorReason: "Insufficient balance",
      })
    ).toEqual({ ok: false, reason: "Insufficient balance" });

    expect(
      parseSslcommerzRefundResponse({ status: "success", refund_ref_id: "" })
    ).toEqual({ ok: false, reason: "missing_refund_reference" });

    expect(parseSslcommerzRefundResponse(null)).toEqual({
      ok: false,
      reason: "invalid_response",
    });
    expect(parseSslcommerzRefundResponse([])).toEqual({
      ok: false,
      reason: "invalid_response",
    });
  });
});

describe("M6 review validation and trust score math", () => {
  it("accepts a valid review and strips spoofed identity/ownership fields", () => {
    const parsed = createReviewSchema.parse({
      orderId: ORDER_ID,
      rating: 5,
      comment: "  Exactly as described, fast delivery.  ",
      reviewerId: SELLER_ID,
      sellerId: SELLER_ID,
      createdAt: "2026-01-01",
    });
    expect(parsed).toEqual({
      orderId: ORDER_ID,
      rating: 5,
      comment: "Exactly as described, fast delivery.",
    });
    expect("reviewerId" in parsed).toBe(false);
    expect("sellerId" in parsed).toBe(false);
  });

  it("rejects out-of-range, fractional, string, or empty reviews", () => {
    const valid = { orderId: ORDER_ID, rating: 4, comment: "Good item" };
    expect(() => createReviewSchema.parse({ ...valid, rating: 0 })).toThrow();
    expect(() => createReviewSchema.parse({ ...valid, rating: 6 })).toThrow();
    expect(() => createReviewSchema.parse({ ...valid, rating: 4.5 })).toThrow();
    expect(() => createReviewSchema.parse({ ...valid, rating: "4" })).toThrow();
    expect(() => createReviewSchema.parse({ ...valid, comment: "   " })).toThrow();
    expect(() => createReviewSchema.parse({ ...valid, orderId: "bad" })).toThrow();
    expect(() =>
      createReviewSchema.parse({ ...valid, comment: "x".repeat(1001) })
    ).toThrow();
  });

  it("validates review list caps and Admin filters", () => {
    expect(myReviewsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(myReviewsQuerySchema.parse({ page: "2", limit: "50" })).toEqual({
      page: 2,
      limit: 50,
    });
    expect(() => myReviewsQuerySchema.parse({ limit: "51" })).toThrow();

    expect(sellerReviewsQuerySchema.parse({})).toEqual({ page: 1, limit: 10 });
    expect(() => sellerReviewsQuerySchema.parse({ limit: "51" })).toThrow();

    expect(
      adminReviewsQuerySchema.parse({
        sellerId: SELLER_ID,
        rating: "5",
        page: "1",
        limit: "20",
      })
    ).toEqual({ sellerId: SELLER_ID, rating: 5, page: 1, limit: 20 });
    expect(() => adminReviewsQuerySchema.parse({ sellerId: "bad" })).toThrow();
    expect(() => adminReviewsQuerySchema.parse({ rating: "6" })).toThrow();
    expect(() => adminReviewsQuerySchema.parse({ rating: "4.5" })).toThrow();
  });

  it("recalculates mean rating and count correctly, including empty sets", () => {
    expect(calculateRatingStats([])).toEqual({
      ratingAverage: 0,
      ratingCount: 0,
    });
    expect(calculateRatingStats([5, 3])).toEqual({
      ratingAverage: 4,
      ratingCount: 2,
    });
    expect(calculateRatingStats([5, 4, 4])).toEqual({
      ratingAverage: 4.33,
      ratingCount: 3,
    });
    expect(calculateRatingStats([5, 4])).toEqual({
      ratingAverage: 4.5,
      ratingCount: 2,
    });
    expect(calculateRatingStats([5, 4, 3, 2, 1])).toEqual({
      ratingAverage: 3,
      ratingCount: 5,
    });
  });
});
