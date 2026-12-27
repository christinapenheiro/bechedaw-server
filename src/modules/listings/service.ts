import { createHash } from "node:crypto";
import { ObjectId, type Filter } from "mongodb";
import type { AuthenticatedUser } from "../../types/auth.js";
import {
  MAX_LISTING_IMAGES,
  type ListingCondition,
} from "../../shared/constants/index.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaginationMeta } from "../../utils/response.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import { findCategoryById } from "../categories/repository.js";
import {
  createNotification,
  notifyAllAdmins,
} from "../notifications/repository.js";
import {
  findActiveCategoryForFilter,
  findActiveCategoryIds,
  findActiveSellerIds,
  findAdminSellersByIds,
  findCategoriesByIds,
  findFeaturedListings,
  findListingById,
  findListings,
  findPublicSellersByIds,
  findSellerVisibility,
  incrementListingViews,
  insertListing,
  LISTING_SORTS,
  updateListing,
  type AdminSellerLookupRecord,
  type CategoryLookupRecord,
  type ListingPatch,
  type PublicSellerLookupRecord,
  type SellerVisibilityRecord,
} from "./repository.js";
import type {
  AdminListingDto,
  AdminSellerDto,
  CategorySummaryDto,
  ListingCardDto,
  ListingDetailDto,
  ListingDto,
  ListingLocation,
  ListingRecord,
  PublicSellerDto,
  SellerListingDto,
} from "./types.js";
import type {
  AdminDeleteListingInput,
  AdminListingListQuery,
  CreateListingInput,
  FeatureListingInput,
  FeaturedListingsQuery,
  ModerateListingInput,
  PublicListingListQuery,
  SellerListingListQuery,
  UpdateListingInput,
  UpdateListingStatusInput,
} from "./validation.js";

const VIEW_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
/** In-process view dedupe map: listingId -> viewer key -> last counted timestamp. */
const viewDedupe = new Map<string, Map<string, number>>();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeLocation(location: ListingLocation): ListingLocation {
  const normalized: ListingLocation = { city: location.city.trim() };
  if (location.area !== undefined && location.area.trim().length > 0) {
    normalized.area = location.area.trim();
  }
  return normalized;
}

export function toListingDto(record: ListingRecord): ListingDto {
  return {
    id: record._id.toHexString(),
    title: record.title,
    description: record.description,
    images: record.images,
    price: record.price,
    currency: record.currency ?? "BDT",
    categoryId: record.categoryId.toHexString(),
    condition: record.condition,
    location: record.location,
    sellerId: record.sellerId.toHexString(),
    approvalStatus: record.approvalStatus,
    status: record.status,
    rejectionReason: record.rejectionReason ?? null,
    quantity: record.quantity,
    isFeatured: Boolean(record.isFeatured),
    isPromoted: Boolean(record.isPromoted),
    views: record.views ?? 0,
    isDeleted: Boolean(record.isDeleted),
    deletedAt: record.deletedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function toCategorySummary(record: CategoryLookupRecord): CategorySummaryDto {
  return {
    id: record._id.toHexString(),
    name: record.name,
    slug: record.slug,
  };
}

function toPublicSellerDto(record: PublicSellerLookupRecord): PublicSellerDto {
  return {
    id: record._id.toHexString(),
    name: record.name,
    businessName: record.businessName ?? null,
    businessDescription: record.businessDescription ?? null,
    ratingAverage: record.ratingAverage ?? 0,
    ratingCount: record.ratingCount ?? 0,
    createdAt: record.createdAt,
  };
}

function toAdminSellerDto(record: AdminSellerLookupRecord): AdminSellerDto {
  return {
    ...toPublicSellerDto(record),
    email: record.email,
    sellerStatus: record.sellerStatus ?? null,
    isSuspended: Boolean(record.isSuspended),
    isBanned: Boolean(record.isBanned),
  };
}

function buildCategoryMap(
  records: CategoryLookupRecord[]
): Map<string, CategorySummaryDto> {
  return new Map(
    records.map((record) => [record._id.toHexString(), toCategorySummary(record)])
  );
}

function buildPublicSellerMap(
  records: PublicSellerLookupRecord[]
): Map<string, PublicSellerDto> {
  return new Map(
    records.map((record) => [record._id.toHexString(), toPublicSellerDto(record)])
  );
}

function buildAdminSellerMap(
  records: AdminSellerLookupRecord[]
): Map<string, AdminSellerDto> {
  return new Map(
    records.map((record) => [record._id.toHexString(), toAdminSellerDto(record)])
  );
}

function uniqueIds(records: ListingRecord[], selector: (record: ListingRecord) => ObjectId): ObjectId[] {
  const seen = new Map<string, ObjectId>();
  for (const record of records) {
    const id = selector(record);
    seen.set(id.toHexString(), id);
  }
  return [...seen.values()];
}

async function attachPublicRelations(records: ListingRecord[]): Promise<ListingCardDto[]> {
  if (records.length === 0) return [];
  const [categories, sellers] = await Promise.all([
    findCategoriesByIds(uniqueIds(records, (record) => record.categoryId)),
    findPublicSellersByIds(uniqueIds(records, (record) => record.sellerId)),
  ]);
  const categoryMap = buildCategoryMap(categories);
  const sellerMap = buildPublicSellerMap(sellers);
  return records.map((record) => ({
    ...toListingDto(record),
    seller: sellerMap.get(record.sellerId.toHexString()) ?? null,
    category: categoryMap.get(record.categoryId.toHexString()) ?? null,
  }));
}

async function attachSellerCategories(records: ListingRecord[]): Promise<SellerListingDto[]> {
  if (records.length === 0) return [];
  const categories = await findCategoriesByIds(uniqueIds(records, (record) => record.categoryId));
  const categoryMap = buildCategoryMap(categories);
  return records.map((record) => ({
    ...toListingDto(record),
    category: categoryMap.get(record.categoryId.toHexString()) ?? null,
  }));
}

async function attachAdminRelations(records: ListingRecord[]): Promise<AdminListingDto[]> {
  if (records.length === 0) return [];
  const [categories, sellers] = await Promise.all([
    findCategoriesByIds(uniqueIds(records, (record) => record.categoryId)),
    findAdminSellersByIds(uniqueIds(records, (record) => record.sellerId)),
  ]);
  const categoryMap = buildCategoryMap(categories);
  const sellerMap = buildAdminSellerMap(sellers);
  return records.map((record) => ({
    ...toListingDto(record),
    seller: sellerMap.get(record.sellerId.toHexString()) ?? null,
    category: categoryMap.get(record.categoryId.toHexString()) ?? null,
  }));
}

export function isPubliclyVisibleListing(
  listing: Pick<ListingRecord, "approvalStatus" | "status" | "isDeleted">,
  seller: Pick<SellerVisibilityRecord, "role" | "sellerStatus" | "isSuspended" | "isBanned"> | null,
  category: Pick<CategoryLookupRecord, "isActive"> | null
): boolean {
  return (
    listing.approvalStatus === "approved" &&
    listing.status === "active" &&
    !listing.isDeleted &&
    Boolean(seller) &&
    seller!.role === "seller" &&
    seller!.sellerStatus === "approved" &&
    !seller!.isSuspended &&
    !seller!.isBanned &&
    category?.isActive === true
  );
}

export interface MaterialComparable {
  title: string;
  description: string;
  images: string[];
  categoryId: string;
  condition: ListingCondition;
}

/**
 * Material edits (title, description, images, category, condition) on an
 * already-approved or rejected listing require re-moderation.
 */
export function isMaterialListingChange(
  current: MaterialComparable,
  next: Partial<MaterialComparable>
): boolean {
  if (next.title !== undefined && next.title !== current.title) return true;
  if (next.description !== undefined && next.description !== current.description) return true;
  if (next.condition !== undefined && next.condition !== current.condition) return true;
  if (next.categoryId !== undefined && next.categoryId !== current.categoryId) return true;
  if (next.images !== undefined) {
    if (next.images.length !== current.images.length) return true;
    for (let index = 0; index < next.images.length; index += 1) {
      if (next.images[index] !== current.images[index]) return true;
    }
  }
  return false;
}

async function buildPublicBaseMatch(): Promise<Filter<ListingRecord> | null> {
  const [activeSellerIds, activeCategoryIds] = await Promise.all([
    findActiveSellerIds(),
    findActiveCategoryIds(),
  ]);
  if (activeSellerIds.length === 0 || activeCategoryIds.length === 0) return null;
  return {
    approvalStatus: "approved",
    status: "active",
    isDeleted: false,
    sellerId: { $in: activeSellerIds },
    categoryId: { $in: activeCategoryIds },
  };
}

function buildMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  };
}

function emptyPageMeta(query: { page: number; limit: number }): PaginationMeta {
  return buildMeta(query.page, query.limit, 0);
}

export interface PublicListingPage {
  items: ListingCardDto[];
  meta: PaginationMeta;
}

export async function listPublicListings(
  query: PublicListingListQuery
): Promise<PublicListingPage> {
  const baseMatch = await buildPublicBaseMatch();
  if (!baseMatch) return { items: [], meta: emptyPageMeta(query) };

  const match: Filter<ListingRecord> = { ...baseMatch };

  if (query.category) {
    const categoryId = await findActiveCategoryForFilter(query.category);
    if (!categoryId) return { items: [], meta: emptyPageMeta(query) };
    match.categoryId = categoryId;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    match.$or = [{ title: regex }, { description: regex }];
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (query.minPrice !== undefined) priceFilter.$gte = query.minPrice;
    if (query.maxPrice !== undefined) priceFilter.$lte = query.maxPrice;
    match.price = priceFilter;
  }

  if (query.condition) match.condition = query.condition;

  if (query.city) {
    match["location.city"] = {
      $regex: `^${escapeRegex(query.city)}$`,
      $options: "i",
    };
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findListings(
    match,
    LISTING_SORTS[query.sort],
    skip,
    query.limit
  );
  const items = await attachPublicRelations(records);
  return { items, meta: buildMeta(query.page, query.limit, total) };
}

export async function listFeaturedListings(
  query: FeaturedListingsQuery
): Promise<ListingCardDto[]> {
  const baseMatch = await buildPublicBaseMatch();
  if (!baseMatch) return [];
  const records = await findFeaturedListings(
    { ...baseMatch, isFeatured: true },
    query.limit
  );
  return attachPublicRelations(records);
}

export async function getPublicListingDetail(
  id: string,
  user?: AuthenticatedUser
): Promise<ListingDetailDto> {
  const record = await findListingById(id);
  if (!record) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const isOwner = user?.id === record.sellerId.toHexString();
  const isAdmin = user?.role === "admin";

  const [categoryRecords, sellerPublicRecords, sellerVisibility] = await Promise.all([
    findCategoriesByIds([record.categoryId]),
    findPublicSellersByIds([record.sellerId]),
    findSellerVisibility(record.sellerId),
  ]);
  const category = categoryRecords[0] ?? null;
  const sellerPublic = sellerPublicRecords[0] ?? null;

  if (!isOwner && !isAdmin) {
    const visible =
      !record.isDeleted &&
      isPubliclyVisibleListing(record, sellerVisibility, category);
    if (!visible) {
      throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    }
  } else if (record.isDeleted && !isAdmin) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  return {
    listing: toListingDto(record),
    seller: sellerPublic ? toPublicSellerDto(sellerPublic) : null,
    category: category ? toCategorySummary(category) : null,
  };
}

export interface ListingViewContext {
  sessionHeader?: string;
  userId?: string;
  ip?: string;
  userAgent?: string;
}

export function resolveListingViewKey(context: ListingViewContext): string {
  const sessionHeader = context.sessionHeader?.trim();
  if (sessionHeader) {
    return `s:${createHash("sha256").update(sessionHeader).digest("hex").slice(0, 32)}`;
  }
  if (context.userId) {
    return `u:${context.userId}`;
  }
  const fingerprint = `${context.ip ?? ""}|${context.userAgent ?? ""}`;
  return `a:${createHash("sha256").update(fingerprint).digest("hex").slice(0, 32)}`;
}

function hasViewedRecently(listingId: string, viewerKey: string, now: number): boolean {
  const entries = viewDedupe.get(listingId);
  if (!entries) return false;

  for (const [key, timestamp] of entries) {
    if (now - timestamp > VIEW_DEDUPE_TTL_MS) {
      entries.delete(key);
    }
  }

  if (entries.size === 0) {
    viewDedupe.delete(listingId);
    return false;
  }

  const lastViewedAt = entries.get(viewerKey);
  if (lastViewedAt === undefined) return false;
  return now - lastViewedAt <= VIEW_DEDUPE_TTL_MS;
}

function markViewed(listingId: string, viewerKey: string, now: number): void {
  let entries = viewDedupe.get(listingId);
  if (!entries) {
    entries = new Map<string, number>();
    viewDedupe.set(listingId, entries);
  }
  entries.set(viewerKey, now);
}

export async function recordListingView(
  id: string,
  user: AuthenticatedUser | undefined,
  context: ListingViewContext
): Promise<{ views: number }> {
  const record = await findListingById(id);
  if (!record || record.isDeleted) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  if (user && user.id === record.sellerId.toHexString()) {
    return { views: record.views ?? 0 };
  }

  const [categoryRecords, sellerVisibility] = await Promise.all([
    findCategoriesByIds([record.categoryId]),
    findSellerVisibility(record.sellerId),
  ]);
  if (!isPubliclyVisibleListing(record, sellerVisibility, categoryRecords[0] ?? null)) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const viewerKey = resolveListingViewKey({
    ...context,
    userId: user?.id,
  });
  const listingKey = record._id.toHexString();
  const now = Date.now();

  if (hasViewedRecently(listingKey, viewerKey, now)) {
    return { views: record.views ?? 0 };
  }

  markViewed(listingKey, viewerKey, now);
  const views = await incrementListingViews(record._id);
  if (views === null) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }
  return { views };
}

function validateImageCount(images: string[]): void {
  if (images.length < 1 || images.length > MAX_LISTING_IMAGES) {
    throw new ApiError(
      400,
      `A listing must have between 1 and ${MAX_LISTING_IMAGES} images.`,
      "INVALID_LISTING_IMAGES"
    );
  }
}

async function ensureActiveCategory(categoryId: string): Promise<CategoryLookupRecord> {
  const category = await findCategoryById(categoryId);
  if (!category || !category.isActive) {
    throw new ApiError(
      400,
      "Please choose an active category.",
      "INVALID_CATEGORY"
    );
  }
  return {
    _id: category._id,
    name: category.name,
    slug: category.slug,
    isActive: category.isActive,
  };
}

export async function createListing(
  user: AuthenticatedUser,
  input: CreateListingInput
): Promise<SellerListingDto> {
  validateImageCount(input.images);
  const category = await ensureActiveCategory(input.categoryId);

  const now = new Date();
  const listingId = new ObjectId();
  const record: ListingRecord = {
    _id: listingId,
    title: input.title.trim(),
    description: input.description.trim(),
    images: input.images.map((image) => image.trim()),
    price: input.price,
    currency: "BDT",
    categoryId: new ObjectId(input.categoryId),
    condition: input.condition,
    location: normalizeLocation(input.location),
    sellerId: new ObjectId(user.id),
    approvalStatus: "pending",
    status: "active",
    rejectionReason: null,
    quantity: input.quantity,
    reservedBy: null,
    reservedUntil: null,
    isFeatured: false,
    isPromoted: false,
    promotionExpiresAt: null,
    views: 0,
    isDeleted: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await withOptionalTransaction(async (session) => {
    await insertListing(record, session);
    await notifyAllAdmins(
      {
        type: "listing_moderation",
        title: "New listing awaiting review",
        message: `${user.name} submitted "${record.title}" for moderation.`,
        entityType: "listing",
        entityId: listingId,
      },
      session
    );
  });

  return { ...toListingDto(record), category: toCategorySummary(category) };
}

async function findOwnedListing(
  listingId: string,
  sellerId: string
): Promise<ListingRecord> {
  const record = await findListingById(listingId);
  if (
    !record ||
    record.isDeleted ||
    record.sellerId.toHexString() !== sellerId
  ) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }
  return record;
}

export async function updateSellerListing(
  user: AuthenticatedUser,
  listingId: string,
  input: UpdateListingInput
): Promise<SellerListingDto> {
  const existing = await findOwnedListing(listingId, user.id);
  const patch: ListingPatch = {};

  if (input.images !== undefined) validateImageCount(input.images);

  if (input.categoryId !== undefined) {
    const nextCategoryId = input.categoryId.trim();
    if (nextCategoryId !== existing.categoryId.toHexString()) {
      await ensureActiveCategory(nextCategoryId);
    }
    patch.categoryId = new ObjectId(nextCategoryId);
  }
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.images !== undefined) patch.images = input.images.map((image) => image.trim());
  if (input.price !== undefined) patch.price = input.price;
  if (input.condition !== undefined) patch.condition = input.condition;
  if (input.location !== undefined) patch.location = normalizeLocation(input.location);
  if (input.quantity !== undefined) patch.quantity = input.quantity;

  const material = isMaterialListingChange(
    {
      title: existing.title,
      description: existing.description,
      images: existing.images,
      categoryId: existing.categoryId.toHexString(),
      condition: existing.condition,
    },
    {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.images !== undefined ? { images: patch.images } : {}),
      ...(patch.categoryId !== undefined
        ? { categoryId: patch.categoryId.toHexString() }
        : {}),
      ...(patch.condition !== undefined ? { condition: patch.condition } : {}),
    }
  );

  const needsReModeration =
    material &&
    (existing.approvalStatus === "approved" || existing.approvalStatus === "rejected");

  if (needsReModeration) {
    patch.approvalStatus = "pending";
    patch.rejectionReason = null;
  }
  patch.updatedAt = new Date();

  const updated = await withOptionalTransaction(async (session) => {
    const result = await updateListing(
      {
        _id: existing._id,
        sellerId: new ObjectId(user.id),
        isDeleted: { $ne: true },
      },
      patch,
      session
    );
    if (!result) {
      throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    }

    if (needsReModeration) {
      await notifyAllAdmins(
        {
          type: "listing_moderation",
          title: "Listing resubmitted for review",
          message: `${user.name} updated "${result.title}" and it requires moderation again.`,
          entityType: "listing",
          entityId: result._id,
        },
        session
      );
    }
    return result;
  });

  const [category] = await findCategoriesByIds([updated.categoryId]);
  return {
    ...toListingDto(updated),
    category: category ? toCategorySummary(category) : null,
  };
}

export async function updateSellerListingStatus(
  user: AuthenticatedUser,
  listingId: string,
  input: UpdateListingStatusInput
): Promise<{ _id: string; status: ListingRecord["status"] }> {
  const existing = await findOwnedListing(listingId, user.id);

  if (input.status === "active") {
    if (existing.quantity < 1) {
      throw new ApiError(
        409,
        "This listing is out of stock. Update the quantity before reactivating it.",
        "OUT_OF_STOCK"
      );
    }
    if (
      existing.reservedBy &&
      existing.reservedUntil &&
      existing.reservedUntil.getTime() > Date.now()
    ) {
      throw new ApiError(
        409,
        "This listing is reserved by a buyer during checkout and cannot be reactivated right now.",
        "LISTING_RESERVED"
      );
    }
  }

  const updated = await updateListing(
    {
      _id: existing._id,
      sellerId: new ObjectId(user.id),
      isDeleted: { $ne: true },
    },
    { status: input.status, updatedAt: new Date() }
  );
  if (!updated) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  return { _id: updated._id.toHexString(), status: updated.status };
}

export async function deleteSellerListing(
  user: AuthenticatedUser,
  listingId: string
): Promise<{ _id: string; isDeleted: true }> {
  const existing = await findOwnedListing(listingId, user.id);
  const now = new Date();
  const updated = await updateListing(
    { _id: existing._id, sellerId: new ObjectId(user.id), isDeleted: { $ne: true } },
    { isDeleted: true, deletedAt: now, updatedAt: now }
  );
  if (!updated) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }
  return { _id: existing._id.toHexString(), isDeleted: true };
}

export interface SellerListingPage {
  items: SellerListingDto[];
  meta: PaginationMeta;
}

export async function listSellerListings(
  user: AuthenticatedUser,
  query: SellerListingListQuery
): Promise<SellerListingPage> {
  const filter: Filter<ListingRecord> = {
    sellerId: new ObjectId(user.id),
    isDeleted: { $ne: true },
  };
  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  if (query.status) filter.status = query.status;

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findListings(
    filter,
    LISTING_SORTS.newest,
    skip,
    query.limit
  );
  const items = await attachSellerCategories(records);
  return { items, meta: buildMeta(query.page, query.limit, total) };
}

export interface AdminListingPage {
  items: AdminListingDto[];
  meta: PaginationMeta;
}

export async function listAdminListings(
  query: AdminListingListQuery
): Promise<AdminListingPage> {
  const filter: Filter<ListingRecord> = { isDeleted: { $ne: true } };
  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  if (query.status) filter.status = query.status;
  if (query.isFeatured !== undefined) filter.isFeatured = query.isFeatured;
  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ title: regex }, { description: regex }];
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total } = await findListings(
    filter,
    LISTING_SORTS.newest,
    skip,
    query.limit
  );
  const items = await attachAdminRelations(records);
  return { items, meta: buildMeta(query.page, query.limit, total) };
}

/**
 * Admin seller overview helper: newest non-deleted listings for one seller.
 */
export async function listSellerListingsForAdmin(
  sellerId: string,
  limit = 50
): Promise<AdminListingDto[]> {
  const { records } = await findListings(
    { sellerId: new ObjectId(sellerId), isDeleted: { $ne: true } },
    LISTING_SORTS.newest,
    0,
    limit
  );
  return attachAdminRelations(records);
}

export async function moderateListing(
  listingId: string,
  input: ModerateListingInput
): Promise<AdminListingDto> {
  const existing = await findListingById(listingId);
  if (!existing || existing.isDeleted) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const rejectionReason =
    input.approvalStatus === "rejected" ? input.rejectionReason?.trim() ?? null : null;
  const now = new Date();

  const updated = await withOptionalTransaction(async (session) => {
    const result = await updateListing(
      { _id: existing._id, isDeleted: { $ne: true } },
      {
        approvalStatus: input.approvalStatus,
        rejectionReason,
        updatedAt: now,
      },
      session
    );
    if (!result) {
      throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    }

    await createNotification(
      {
        recipientId: existing.sellerId,
        type: "listing_moderation",
        title:
          input.approvalStatus === "approved"
            ? "Listing approved"
            : "Listing rejected",
        message:
          input.approvalStatus === "approved"
            ? `Your listing "${existing.title}" was approved. It is publicly visible whenever it is active.`
            : `Your listing "${existing.title}" was rejected. Reason: ${rejectionReason}`,
        entityType: "listing",
        entityId: existing._id,
      },
      session
    );

    return result;
  });

  const [dto] = await attachAdminRelations([updated]);
  return dto as AdminListingDto;
}

export async function featureListing(
  listingId: string,
  input: FeatureListingInput
): Promise<{ _id: string; isFeatured: boolean }> {
  const existing = await findListingById(listingId);
  if (!existing || existing.isDeleted) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  if (input.isFeatured && existing.approvalStatus !== "approved") {
    throw new ApiError(
      400,
      "Only approved listings can be featured.",
      "LISTING_NOT_APPROVED"
    );
  }

  const updated = await updateListing(
    { _id: existing._id, isDeleted: { $ne: true } },
    { isFeatured: input.isFeatured, updatedAt: new Date() }
  );
  if (!updated) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }
  return { _id: updated._id.toHexString(), isFeatured: updated.isFeatured };
}

export async function adminDeleteListing(
  listingId: string,
  input: AdminDeleteListingInput
): Promise<{ _id: string; isDeleted: true }> {
  const existing = await findListingById(listingId);
  if (!existing || existing.isDeleted) {
    throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
  }

  const reason = input.reason?.trim();
  const now = new Date();

  await withOptionalTransaction(async (session) => {
    const result = await updateListing(
      { _id: existing._id, isDeleted: { $ne: true } },
      { isDeleted: true, deletedAt: now, updatedAt: now },
      session
    );
    if (!result) {
      throw new ApiError(404, "Listing not found.", "LISTING_NOT_FOUND");
    }

    await createNotification(
      {
        recipientId: existing.sellerId,
        type: "listing_moderation",
        title: "Listing removed by administrator",
        message: reason
          ? `Your listing "${existing.title}" was removed by an administrator. Reason: ${reason}`
          : `Your listing "${existing.title}" was removed by an administrator.`,
        entityType: "listing",
        entityId: existing._id,
      },
      session
    );
  });

  return { _id: existing._id.toHexString(), isDeleted: true };
}
