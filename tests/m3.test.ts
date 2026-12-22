import { describe, expect, it } from "vitest";
import { LISTING_SORTS } from "../src/modules/listings/repository.js";
import {
  isMaterialListingChange,
  isPubliclyVisibleListing,
  resolveListingViewKey,
} from "../src/modules/listings/service.js";
import {
  adminDeleteListingSchema,
  adminListingListQuerySchema,
  createListingSchema,
  featureListingSchema,
  featuredListingsQuerySchema,
  moderateListingSchema,
  publicListingListQuerySchema,
  sellerListingListQuerySchema,
  updateListingSchema,
  updateListingStatusSchema,
} from "../src/modules/listings/validation.js";

const CATEGORY_ID = "507f1f77bcf86cd799439012";
const OTHER_CATEGORY_ID = "507f1f77bcf86cd799439013";
const IMAGE_1 = "https://res.cloudinary.com/demo/image/upload/a.jpg";
const IMAGE_2 = "https://res.cloudinary.com/demo/image/upload/b.jpg";

const validCreateInput = {
  title: "Used iPhone 13",
  description: "A gently used iPhone 13 with a clean screen and original box.",
  images: [IMAGE_1],
  price: 45000,
  categoryId: CATEGORY_ID,
  condition: "used" as const,
  location: { city: "Dhaka", area: "Dhanmondi" },
};

describe("listing validation", () => {
  it("accepts a valid create payload and defaults quantity to 1", () => {
    const parsed = createListingSchema.parse(validCreateInput);
    expect(parsed.quantity).toBe(1);
    expect(parsed.location.city).toBe("Dhaka");
  });

  it("rejects invalid price, images, condition, and mass-assigned fields", () => {
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, price: 0 })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, price: -10 })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, images: [] })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({
        ...validCreateInput,
        images: [IMAGE_1, IMAGE_2, IMAGE_1, IMAGE_2, IMAGE_1, IMAGE_2],
      })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, condition: "good" })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, categoryId: "not-an-id" })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, approvalStatus: "approved" })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, isFeatured: true })
    ).toThrow();
    expect(() =>
      createListingSchema.parse({ ...validCreateInput, sellerId: CATEGORY_ID })
    ).toThrow();
  });

  it("requires at least one field on update and blocks privileged fields", () => {
    expect(() => updateListingSchema.parse({})).toThrow();
    expect(updateListingSchema.parse({ price: 42000 }).price).toBe(42000);
    expect(() =>
      updateListingSchema.parse({ isFeatured: true })
    ).toThrow();
    expect(() =>
      updateListingSchema.parse({ approvalStatus: "approved" })
    ).toThrow();
    expect(() =>
      updateListingSchema.parse({ sellerId: OTHER_CATEGORY_ID })
    ).toThrow();
  });

  it("validates availability status updates", () => {
    expect(updateListingStatusSchema.parse({ status: "sold" }).status).toBe("sold");
    expect(() =>
      updateListingStatusSchema.parse({ status: "deleted" })
    ).toThrow();
  });

  it("validates the public list query, defaults, and price range", () => {
    const defaults = publicListingListQuerySchema.parse({});
    expect(defaults.sort).toBe("newest");
    expect(defaults.page).toBe(1);
    expect(defaults.limit).toBe(12);

    const filtered = publicListingListQuerySchema.parse({
      q: "iphone",
      category: "electronics",
      minPrice: "1000",
      maxPrice: "50000",
      condition: "like-new",
      city: "Dhaka",
      sort: "price_asc",
      page: "2",
      limit: "24",
    });
    expect(filtered.minPrice).toBe(1000);
    expect(filtered.maxPrice).toBe(50000);
    expect(filtered.sort).toBe("price_asc");

    expect(() =>
      publicListingListQuerySchema.parse({ minPrice: "5000", maxPrice: "1000" })
    ).toThrow();
    expect(() =>
      publicListingListQuerySchema.parse({ limit: "49" })
    ).toThrow();
    expect(() =>
      publicListingListQuerySchema.parse({ minPrice: "abc" })
    ).toThrow();
    expect(() =>
      publicListingListQuerySchema.parse({ condition: "good" })
    ).toThrow();
    expect(() =>
      publicListingListQuerySchema.parse({ sort: "random" })
    ).toThrow();
  });

  it("caps featured, seller, and admin list queries", () => {
    expect(featuredListingsQuerySchema.parse({}).limit).toBe(8);
    expect(() => featuredListingsQuerySchema.parse({ limit: "21" })).toThrow();

    const sellerQuery = sellerListingListQuerySchema.parse({});
    expect(sellerQuery.page).toBe(1);
    expect(sellerQuery.limit).toBe(20);

    const adminQuery = adminListingListQuerySchema.parse({ isFeatured: "true" });
    expect(adminQuery.isFeatured).toBe(true);
    const adminFalse = adminListingListQuerySchema.parse({ isFeatured: "false" });
    expect(adminFalse.isFeatured).toBe(false);
    expect(() =>
      adminListingListQuerySchema.parse({ isFeatured: "yes" })
    ).toThrow();
  });

  it("requires a rejection reason when moderating and validates flags", () => {
    expect(
      moderateListingSchema.parse({ approvalStatus: "approved" }).approvalStatus
    ).toBe("approved");
    expect(() =>
      moderateListingSchema.parse({ approvalStatus: "rejected" })
    ).toThrow();
    expect(() =>
      moderateListingSchema.parse({
        approvalStatus: "rejected",
        rejectionReason: "no",
      })
    ).toThrow();
    expect(
      moderateListingSchema.parse({
        approvalStatus: "rejected",
        rejectionReason: "Images do not match the item.",
      }).rejectionReason
    ).toBe("Images do not match the item.");

    expect(featureListingSchema.parse({ isFeatured: true }).isFeatured).toBe(true);
    expect(() => featureListingSchema.parse({ isFeatured: "true" })).toThrow();
    expect(adminDeleteListingSchema.parse({})).toEqual({});
    expect(adminDeleteListingSchema.parse(undefined)).toEqual({});
    expect(() => adminDeleteListingSchema.parse({ reason: "x" })).toThrow();
  });
});

describe("listing service helpers", () => {
  const current = {
    title: "Used iPhone 13",
    description: "A gently used iPhone 13 with a clean screen and original box.",
    images: [IMAGE_1, IMAGE_2],
    categoryId: CATEGORY_ID,
    condition: "used" as const,
  };

  it("detects material listing edits only for re-moderation fields", () => {
    expect(isMaterialListingChange(current, {})).toBe(false);
    expect(isMaterialListingChange(current, { title: current.title })).toBe(false);
    expect(isMaterialListingChange(current, { images: [IMAGE_1, IMAGE_2] })).toBe(false);
    expect(isMaterialListingChange(current, { title: "Updated title" })).toBe(true);
    expect(isMaterialListingChange(current, { description: "Changed description text" })).toBe(true);
    expect(isMaterialListingChange(current, { condition: "like-new" })).toBe(true);
    expect(isMaterialListingChange(current, { categoryId: OTHER_CATEGORY_ID })).toBe(true);
    expect(isMaterialListingChange(current, { images: [IMAGE_2, IMAGE_1] })).toBe(true);
    expect(isMaterialListingChange(current, { images: [IMAGE_1] })).toBe(true);
  });

  it("enforces the public visibility rule", () => {
    const approvedActive = {
      approvalStatus: "approved" as const,
      status: "active" as const,
      isDeleted: false,
    };
    const activeSeller = {
      role: "seller" as const,
      sellerStatus: "approved" as const,
      isSuspended: false,
      isBanned: false,
    };
    const activeCategory = { isActive: true };

    expect(isPubliclyVisibleListing(approvedActive, activeSeller, activeCategory)).toBe(true);
    expect(
      isPubliclyVisibleListing({ ...approvedActive, approvalStatus: "pending" }, activeSeller, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing({ ...approvedActive, status: "sold" }, activeSeller, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing({ ...approvedActive, isDeleted: true }, activeSeller, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(approvedActive, { ...activeSeller, isSuspended: true }, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(approvedActive, { ...activeSeller, isBanned: true }, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(approvedActive, { ...activeSeller, sellerStatus: "pending" }, activeCategory)
    ).toBe(false);
    expect(
      isPubliclyVisibleListing(approvedActive, activeSeller, { isActive: false })
    ).toBe(false);
    expect(isPubliclyVisibleListing(approvedActive, null, activeCategory)).toBe(false);
  });

  it("builds stable, non-raw view dedupe keys", () => {
    const bySession = resolveListingViewKey({ sessionHeader: "session-abc" });
    expect(bySession).toMatch(/^s:[a-f0-9]{32}$/);
    expect(bySession).not.toContain("session-abc");
    expect(resolveListingViewKey({ sessionHeader: "session-abc" })).toBe(bySession);
    expect(resolveListingViewKey({ sessionHeader: "session-xyz" })).not.toBe(bySession);
    expect(resolveListingViewKey({ userId: "507f1f77bcf86cd799439011" })).toBe(
      "u:507f1f77bcf86cd799439011"
    );
    const anonA = resolveListingViewKey({ ip: "127.0.0.1", userAgent: "AgentA" });
    const anonB = resolveListingViewKey({ ip: "127.0.0.1", userAgent: "AgentB" });
    expect(anonA).toMatch(/^a:[a-f0-9]{32}$/);
    expect(anonA).not.toBe(anonB);
  });

  it("defines sort options expected by the API", () => {
    expect(Object.keys(LISTING_SORTS).sort()).toEqual([
      "newest",
      "popular",
      "price_asc",
      "price_desc",
    ]);
  });
});
