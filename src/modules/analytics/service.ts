import { ObjectId } from "mongodb";
import type { AuthenticatedUser } from "../../types/auth.js";
import { listMyPurchases, listMySales } from "../orders/service.js";
import { listMyReviews } from "../reviews/service.js";
import {
  fillApprovalTrends,
  fillMonthlyCounts,
  fillMonthlyRevenue,
  getMonthKeys,
  getWindowStart,
  roundMoney,
} from "./helpers.js";
import {
  aggregateAdminApprovedSellers,
  aggregateAdminListingStatusDistribution,
  aggregateAdminMonthlyListings,
  aggregateAdminMonthlyOrders,
  aggregateAdminMonthlyRevenue,
  aggregateAdminOrderTotals,
  aggregateAdminPendingSellerApps,
  aggregateAdminTotalUsers,
  aggregateApprovalTrends,
  aggregateBuyerOrderSummary,
  aggregatePopularCategories,
  aggregateSellerListingCounts,
  aggregateSellerMonthlyRevenue,
  aggregateSellerOrderTotals,
  aggregateUserWishlistCount,
} from "./repository.js";
import type {
  AdminAnalyticsOverviewDto,
  AnalyticsMonths,
  BuyerAnalyticsDto,
  SellerAnalyticsDto,
} from "./types.js";

const RECENT_ITEMS_LIMIT = 5;

export async function getBuyerAnalytics(
  user: AuthenticatedUser
): Promise<BuyerAnalyticsDto> {
  const buyerId = new ObjectId(user.id);

  const [summary, wishlistCount, purchases, reviews] = await Promise.all([
    aggregateBuyerOrderSummary(buyerId),
    aggregateUserWishlistCount(buyerId),
    listMyPurchases(user, { page: 1, limit: RECENT_ITEMS_LIMIT }),
    listMyReviews(user, { page: 1, limit: RECENT_ITEMS_LIMIT }),
  ]);

  return {
    totalOrders: summary.totalOrders,
    totalSpent: roundMoney(summary.totalSpent),
    wishlistCount,
    recentOrders: purchases.items,
    recentReviews: reviews.items,
  };
}

export async function getSellerAnalytics(
  user: AuthenticatedUser,
  months: AnalyticsMonths,
  now: Date = new Date()
): Promise<SellerAnalyticsDto> {
  const sellerId = new ObjectId(user.id);
  const monthKeys = getMonthKeys(now, months);
  const windowStart = getWindowStart(now, months);

  const [listingCounts, totals, monthlyRows, sales] = await Promise.all([
    aggregateSellerListingCounts(sellerId),
    aggregateSellerOrderTotals(sellerId),
    aggregateSellerMonthlyRevenue(sellerId, windowStart),
    listMySales(user, { page: 1, limit: RECENT_ITEMS_LIMIT }),
  ]);

  return {
    listingCounts,
    totalOrders: totals.totalOrders,
    revenueHeldEscrow: roundMoney(totals.revenueHeldEscrow),
    revenueReleased: roundMoney(totals.revenueReleased),
    pendingShipments: totals.pendingShipments,
    monthlyRevenue: fillMonthlyRevenue(monthKeys, monthlyRows),
    recentOrders: sales.items,
  };
}

export async function getAdminAnalyticsOverview(
  months: AnalyticsMonths,
  now: Date = new Date()
): Promise<AdminAnalyticsOverviewDto> {
  const monthKeys = getMonthKeys(now, months);
  const windowStart = getWindowStart(now, months);

  const [
    totalUsers,
    approvedSellers,
    pendingSellerApps,
    listingStatusDist,
    orderTotals,
    monthlyOrderRows,
    monthlyListingRows,
    monthlyRevenueRows,
    popularCategories,
    approvalRows,
  ] = await Promise.all([
    aggregateAdminTotalUsers(),
    aggregateAdminApprovedSellers(),
    aggregateAdminPendingSellerApps(),
    aggregateAdminListingStatusDistribution(),
    aggregateAdminOrderTotals(),
    aggregateAdminMonthlyOrders(windowStart),
    aggregateAdminMonthlyListings(windowStart),
    aggregateAdminMonthlyRevenue(windowStart),
    aggregatePopularCategories(),
    aggregateApprovalTrends(windowStart),
  ]);

  return {
    totalUsers,
    // FR-064: total sellers covers approved seller accounts plus pending applications.
    totalSellers: approvedSellers + pendingSellerApps,
    listingStatusDist,
    totalOrders: orderTotals.totalOrders,
    gmv: roundMoney(orderTotals.gmv),
    commissionRevenue: roundMoney(orderTotals.commissionRevenue),
    monthlyOrders: fillMonthlyCounts(monthKeys, monthlyOrderRows),
    monthlyListings: fillMonthlyCounts(monthKeys, monthlyListingRows),
    monthlyRevenue: fillMonthlyRevenue(monthKeys, monthlyRevenueRows),
    popularCategories,
    pendingSellerApps,
    approvalTrends: fillApprovalTrends(monthKeys, approvalRows),
  };
}
