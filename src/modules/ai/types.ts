import type { ListingCondition } from "../../shared/constants/index.js";

export interface AssistantHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Public, listing-only card returned by the assistant. Never contains
 * seller account, buyer, order, contact, or document fields.
 */
export interface SafeListingCard {
  id: string;
  title: string;
  price: number;
  currency: string;
  condition: ListingCondition;
  location: {
    city: string;
    area?: string;
  };
  image: string | null;
  categoryId: string;
  categoryName: string | null;
}

export interface AssistantChatResponse {
  reply: string;
  recommendedListings: SafeListingCard[];
}

export interface AssistantCategoryCandidate {
  id: string;
  name: string;
  slug: string;
  description: string;
}

/**
 * Public listing fields used as grounding context for the AI provider.
 * Only approved + active, non-deleted listings from approved/active sellers
 * and active categories are loaded. No private fields are selected.
 */
export interface AssistantListingCandidate {
  id: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  condition: ListingCondition;
  location: {
    city: string;
    area?: string;
  };
  image: string | null;
  categoryId: string;
  categoryName: string | null;
  isFeatured: boolean;
}

export interface AssistantContext {
  categories: AssistantCategoryCandidate[];
  listings: AssistantListingCandidate[];
}
