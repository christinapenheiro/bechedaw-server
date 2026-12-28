import type { OrderDto } from "../orders/types.js";
import type { ReviewDto } from "../reviews/types.js";

export type AnalyticsMonths = 6 | 12;

export interface MonthlyRevenuePoint {
  /** UTC calendar month in `YYYY-MM` format. */
  month: string;
  revenue: number;
}

export interface MonthlyCountPoint {
  /** UTC calendar month in `YYYY-MM` format. */
  month: string;
  count: number;
}

export interface ApprovalTrendPoint {
  /** UTC calendar month in `YYYY-MM` format. */
  month: string;
  approved: number;
  rejected: number;
}

export interface PopularCategoryPoint {
  categoryId: string;
  name: string;
  count: number;
}

export interface ListingStatusCounts {
  active: number;
  pending: number;
  sold: number;
}

export interface BuyerAnalyticsDto {
  totalOrders: number;
  totalSpent: number;
  wishlistCount: number;
  recentOrders: OrderDto[];
  recentReviews: ReviewDto[];
}

export interface SellerAnalyticsDto {
  listingCounts: ListingStatusCounts;
  totalOrders: number;
  revenueHeldEscrow: number;
  revenueReleased: number;
  pendingShipments: number;
  monthlyRevenue: MonthlyRevenuePoint[];
  recentOrders: OrderDto[];
}

export interface AdminAnalyticsOverviewDto {
  totalUsers: number;
  totalSellers: number;
  listingStatusDist: ListingStatusCounts;
  totalOrders: number;
  gmv: number;
  commissionRevenue: number;
  monthlyOrders: MonthlyCountPoint[];
  monthlyListings: MonthlyCountPoint[];
  monthlyRevenue: MonthlyRevenuePoint[];
  popularCategories: PopularCategoryPoint[];
  pendingSellerApps: number;
  approvalTrends: ApprovalTrendPoint[];
}
