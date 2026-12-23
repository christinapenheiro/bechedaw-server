import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import {
  isPubliclyVisibleListing,
  resolveListingViewKey,
} from "../src/modules/listings/service.js";
import { toReviewDto } from "../src/modules/reviews/service.js";
import { testimonialsQuerySchema } from "../src/modules/reviews/validation.js";
import { wishlistQuerySchema } from "../src/modules/users/validation.js";

const LISTING_ID = new ObjectId("507f1f77bcf86cd799439011");
const ORDER_ID = new ObjectId("507f1f77bcf86cd799439012");
const REVIEWER_ID = new ObjectId("507f1f77bcf86cd799439013");
const SELLER_ID = new ObjectId("507f1f77bcf86cd799439014");

describe("M4 wishlist validation", () => {
  it("applies default pagination and rejects out-of-range values", () => {
    const defaults = wishlistQuerySchema.parse({});
    expect(defaults).toEqual({ page: 1, limit: 12 });

    const parsed = wishlistQuerySchema.parse({ page: "2", limit: "50" });
    expect(parsed).toEqual({ page: 2, limit: 50 });

    expect(() => wishlistQuerySchema.parse({ page: "0" })).toThrow();
    expect(() => wishlistQuerySchema.parse({ limit: "51" })).toThrow();
    expect(() => wishlistQuerySchema.parse({ limit: "1.5" })).toThrow();
  });
});

describe("M4 homepage testimonials validation", () => {
  it("defaults to six items with a maximum of twelve", () => {
    expect(testimonialsQuerySchema.parse({})).toEqual({ limit: 6 });
    expect(testimonialsQuerySchema.parse({ limit: "12" })).toEqual({ limit: 12 });

    expect(() => testimonialsQuerySchema.parse({ limit: "0" })).toThrow();
    expect(() => testimonialsQuerySchema.parse({ limit: "13" })).toThrow();
    expect(() => testimonialsQuerySchema.parse({ limit: "2.5" })).toThrow();
  });

  it("maps review records to a safe public DTO", () => {
    const createdAt = new Date("2026-12-20T10:00:00.000Z");
    const dto = toReviewDto({
      _id: LISTING_ID,
      orderId: ORDER_ID,
      reviewerId: REVIEWER_ID,
      sellerId: SELLER_ID,
      listingId: LISTING_ID,
      rating: 5,
      comment: "Exactly as described and shipped quickly.",
      createdAt,
    });

    expect(dto).toEqual({
      id: LISTING_ID.toHexString(),
      orderId: ORDER_ID.toHexString(),
      reviewerId: REVIEWER_ID.toHexString(),
      sellerId: SELLER_ID.toHexString(),
      listingId: LISTING_ID.toHexString(),
      rating: 5,
      comment: "Exactly as described and shipped quickly.",
      createdAt,
    });
  });
});

describe("M4 public visibility and view dedupe key", () => {
  const visibleListing = {
    approvalStatus: "approved" as const,
    status: "active" as const,
    isDeleted: false,
  };
  const approvedSeller = {
    role: "seller" as const,
    sellerStatus: "approved" as const,
    isSuspended: false,
    isBanned: false,
  };
  const activeCategory = { isActive: true };

  it("requires every BR-001 visibility condition", () => {
    expect(
      isPubliclyVisibleListing(visibleListing, approvedSeller, activeCategory)
    ).toBe(true);

    expect(
      isPubliclyVisibleListing(
        { ...visibleListing, approvalStatus: "pending" },
        approvedSeller,
        activeCategory
      )
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(
        { ...visibleListing, status: "sold" },
        approvedSeller,
        activeCategory
      )
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(
        { ...visibleListing, isDeleted: true },
        approvedSeller,
        activeCategory
      )
    ).toBe(false);
    expect(isPubliclyVisibleListing(visibleListing, null, activeCategory)).toBe(false);
    expect(
      isPubliclyVisibleListing(
        visibleListing,
        { ...approvedSeller, role: "user" },
        activeCategory
      )
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(
        visibleListing,
        { ...approvedSeller, sellerStatus: "pending" },
        activeCategory
      )
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(
        visibleListing,
        { ...approvedSeller, isSuspended: true },
        activeCategory
      )
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(
        visibleListing,
        { ...approvedSeller, isBanned: true },
        activeCategory
      )
    ).toBe(false);
    expect(isPubliclyVisibleListing(visibleListing, approvedSeller, null)).toBe(false);
    expect(
      isPubliclyVisibleListing(visibleListing, approvedSeller, { isActive: false })
    ).toBe(false);
  });

  it("prefers the view session header and never exposes it in the key", () => {
    const withSession = resolveListingViewKey({
      sessionHeader: "  visitor-session-123  ",
      userId: "user-a",
      ip: "127.0.0.1",
      userAgent: "agent",
    });
    const sameSession = resolveListingViewKey({
      sessionHeader: "visitor-session-123",
      userId: "user-b",
    });
    const otherSession = resolveListingViewKey({
      sessionHeader: "visitor-session-456",
      userId: "user-a",
    });

    expect(withSession).toBe(sameSession);
    expect(withSession).not.toBe(otherSession);
    expect(withSession.startsWith("s:")).toBe(true);
    expect(withSession).not.toContain("visitor-session");

    expect(resolveListingViewKey({ userId: "user-a" })).toBe("u:user-a");
    expect(resolveListingViewKey({ ip: "10.0.0.1", userAgent: "agent-a" })).toBe(
      resolveListingViewKey({ ip: "10.0.0.1", userAgent: "agent-a" })
    );
    expect(resolveListingViewKey({ ip: "10.0.0.1", userAgent: "agent-a" })).not.toBe(
      resolveListingViewKey({ ip: "10.0.0.2", userAgent: "agent-a" })
    );
  });
});
