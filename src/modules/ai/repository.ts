import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { ListingCondition } from "../../shared/constants/index.js";
import { findActiveSellerIds } from "../listings/repository.js";
import type {
  AssistantCategoryCandidate,
  AssistantContext,
  AssistantListingCandidate,
} from "./types.js";

const ASSISTANT_LISTING_LIMIT = 40;
const ASSISTANT_PADDING_MINIMUM = 20;
const ASSISTANT_DESCRIPTION_MAX_LENGTH = 280;
const MAX_SEARCH_TOKENS = 8;

const STOP_WORDS = new Set([
  "about",
  "and",
  "any",
  "are",
  "around",
  "available",
  "best",
  "budget",
  "buy",
  "buying",
  "can",
  "cheap",
  "could",
  "find",
  "for",
  "from",
  "get",
  "good",
  "have",
  "how",
  "looking",
  "less",
  "like",
  "listings",
  "matching",
  "need",
  "please",
  "price",
  "product",
  "products",
  "recommend",
  "sell",
  "selling",
  "seller",
  "show",
  "some",
  "taka",
  "than",
  "that",
  "the",
  "there",
  "these",
  "this",
  "under",
  "want",
  "what",
  "with",
  "would",
  "you",
  "your",
  "bdt",
  "tk",
]);

interface AssistantListingRecord {
  _id: ObjectId;
  title: string;
  description: string;
  price: number;
  currency?: string;
  condition: ListingCondition;
  location?: { city: string; area?: string };
  images?: string[];
  categoryId: ObjectId;
  isFeatured?: boolean;
}

interface AssistantCategoryRecord {
  _id: ObjectId;
  name: string;
  slug: string;
  description?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extracts lightweight keyword tokens from a natural-language shopping
 * request so candidate grounding queries can be scoped server-side instead
 * of loading the entire catalogue.
 */
export function extractSearchTokens(message: string): string[] {
  const rawTokens = message
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3)
    .filter((token) => !STOP_WORDS.has(token))
    .filter((token) => !/^\d+$/.test(token));

  const unique = new Set<string>();
  for (const token of rawTokens) {
    unique.add(token);
    if (unique.size >= MAX_SEARCH_TOKENS) break;
  }
  return [...unique];
}

function toCategoryCandidate(
  record: AssistantCategoryRecord
): AssistantCategoryCandidate {
  return {
    id: record._id.toHexString(),
    name: record.name,
    slug: record.slug,
    description: record.description ?? "",
  };
}

function toListingCandidate(
  record: AssistantListingRecord,
  categoryMap: Map<string, string>
): AssistantListingCandidate {
  const location: { city: string; area?: string } = {
    city: record.location?.city ?? "",
  };
  if (record.location?.area) {
    location.area = record.location.area;
  }

  return {
    id: record._id.toHexString(),
    title: record.title,
    description: (record.description ?? "").slice(
      0,
      ASSISTANT_DESCRIPTION_MAX_LENGTH
    ),
    price: record.price,
    currency: record.currency ?? "BDT",
    condition: record.condition,
    location,
    image: record.images?.[0] ?? null,
    categoryId: record.categoryId.toHexString(),
    categoryName: categoryMap.get(record.categoryId.toHexString()) ?? null,
    isFeatured: Boolean(record.isFeatured),
  };
}

const LISTING_LIST_PROJECTION = {
  title: 1,
  description: 1,
  price: 1,
  currency: 1,
  condition: 1,
  location: 1,
  images: 1,
  categoryId: 1,
  isFeatured: 1,
} as const;

function listingsCollection() {
  return getDb().collection<AssistantListingRecord>(COLLECTIONS.LISTINGS);
}

function categoriesCollection() {
  return getDb().collection<AssistantCategoryRecord>(COLLECTIONS.CATEGORIES);
}

/**
 * Read-only grounding query against public listings and active categories.
 * Applies the same public visibility rules as listing discovery: approved +
 * active + non-deleted listing from an approved, active (non-suspended,
 * non-banned) seller in an active category.
 */
export async function loadAssistantContext(
  message: string
): Promise<AssistantContext> {
  const [activeSellers, activeCategories] = await Promise.all([
    findActiveSellerIds(),
    categoriesCollection()
      .find(
        { isActive: true },
        { projection: { name: 1, slug: 1, description: 1 } }
      )
      .sort({ name: 1 })
      .toArray(),
  ]);

  const categories = activeCategories.map(toCategoryCandidate);
  const categoryMap = new Map(
    activeCategories.map((category) => [
      category._id.toHexString(),
      category.name,
    ])
  );

  if (activeSellers.length === 0 || activeCategories.length === 0) {
    return { categories, listings: [] };
  }

  const activeCategoryIds = activeCategories.map((category) => category._id);
  const baseMatch = {
    approvalStatus: "approved",
    status: "active",
    isDeleted: false,
    sellerId: { $in: activeSellers },
    categoryId: { $in: activeCategoryIds },
  };

  const tokens = extractSearchTokens(message);
  let records: AssistantListingRecord[] = [];

  if (tokens.length > 0) {
    const keywordPattern = new RegExp(
      tokens.map((token) => escapeRegex(token)).join("|"),
      "i"
    );
    records = (await listingsCollection()
      .find(
        {
          ...baseMatch,
          $or: [
            { title: keywordPattern },
            { description: keywordPattern },
            { "location.city": keywordPattern },
            { "location.area": keywordPattern },
          ],
        },
        { projection: LISTING_LIST_PROJECTION }
      )
      .sort({ isFeatured: -1, createdAt: -1, _id: -1 })
      .limit(ASSISTANT_LISTING_LIMIT)
      .toArray()) as AssistantListingRecord[];

    if (records.length < ASSISTANT_PADDING_MINIMUM) {
      const existingIds = records.map((record) => record._id);
      const remaining = ASSISTANT_LISTING_LIMIT - records.length;
      const padding = (await listingsCollection()
        .find(
          {
            ...baseMatch,
            ...(existingIds.length > 0
              ? { _id: { $nin: existingIds } }
              : {}),
          },
          { projection: LISTING_LIST_PROJECTION }
        )
        .sort({ isFeatured: -1, createdAt: -1, _id: -1 })
        .limit(remaining)
        .toArray()) as AssistantListingRecord[];
      records = [...records, ...padding];
    }
  } else {
    records = (await listingsCollection()
      .find(baseMatch, { projection: LISTING_LIST_PROJECTION })
      .sort({ isFeatured: -1, createdAt: -1, _id: -1 })
      .limit(ASSISTANT_LISTING_LIMIT)
      .toArray()) as AssistantListingRecord[];
  }

  return {
    categories,
    listings: records.map((record) => toListingCandidate(record, categoryMap)),
  };
}
