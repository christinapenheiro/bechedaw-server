export const CURRENCY = "BDT" as const;

export const MAX_LISTING_IMAGES = 5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (images & NID)
export const CHECKOUT_LOCK_MINUTES = 15;

export const ROLES = ["admin", "user", "seller"] as const;
export type Role = (typeof ROLES)[number];

export const SELLER_STATUSES = ["pending", "approved", "rejected"] as const;
export type SellerStatus = (typeof SELLER_STATUSES)[number];

export const LISTING_APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ListingApprovalStatus = (typeof LISTING_APPROVAL_STATUSES)[number];

export const LISTING_STATUSES = ["active", "pending", "sold"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_CONDITIONS = ["new", "like-new", "used", "refurbished"] as const;
export type ListingCondition = (typeof LISTING_CONDITIONS)[number];

export const ORDER_STATUSES = [
  "confirmed",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "cancelled", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ESCROW_STATUSES = ["held", "released", "refunded"] as const;
export type EscrowStatus = (typeof ESCROW_STATUSES)[number];

export const BD_CITIES = [
  "Dhaka",
  "Chattogram",
  "Sylhet",
  "Rajshahi",
  "Khulna",
  "Barishal",
  "Rangpur",
  "Mymensingh",
] as const;
