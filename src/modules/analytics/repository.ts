import type { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { COLLECTIONS } from "../../config/indexes.js";
import type { ListingDocument } from "../listings/types.js";
import type { OrderDocument } from "../payments/types.js";
import type { SellerApplicationDocument } from "../sellers/types.js";
import type { UserDocument } from "../users/types.js";
import type {
  ApprovalTrendPoint,
  ListingStatusCounts,
  MonthlyCountPoint,
  MonthlyRevenuePoint,
  PopularCategoryPoint,
} from "./types.js";

const ELIGIBLE_PAID_ORDER_CONDITION = {
  $and: [
    { $eq: ["$paymentStatus", "paid"] },
    { $not: [{ $in: ["$status", ["cancelled", "refunded"]] }] },
  ],
} as const;

const POPULAR_CATEGORY_LIMIT = 6;

function ordersCollection() {
  return getDb().collection<OrderDocument>(COLLECTIONS.ORDERS);
}

function listingsCollection() {
  return getDb().collection<ListingDocument>(COLLECTIONS.LISTINGS);
}

function usersCollection() {
  return getDb().collection<UserDocument>(COLLECTIONS.USERS);
}

function applicationsCollection() {
  return getDb().collection<SellerApplicationDocument>(
    COLLECTIONS.SELLER_APPLICATIONS
  );
}

export interface BuyerOrderSummaryAggregate {
  totalOrders: number;
  totalSpent: number;
}

/**
 * Buyer order summary: `totalOrders` counts every order the buyer placed,
 * while `totalSpent` only includes paid orders that are not cancelled or
 * refunded.
 */
export async function aggregateBuyerOrderSummary(
  buyerId: ObjectId
): Promise<BuyerOrderSummaryAggregate> {
  const [row] = await ordersCollection()
    .aggregate<BuyerOrderSummaryAggregate & { _id: null }>([
      { $match: { buyerId } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalSpent: {
            $sum: {
              $cond: [ELIGIBLE_PAID_ORDER_CONDITION, "$amount", 0],
            },
          },
        },
      },
      { $project: { _id: 0, totalOrders: 1, totalSpent: 1 } },
    ])
    .toArray();

  return {
    totalOrders: row?.totalOrders ?? 0,
    totalSpent: row?.totalSpent ?? 0,
  };
}

export async function aggregateUserWishlistCount(
  userId: ObjectId
): Promise<number> {
  const [row] = await usersCollection()
    .aggregate<{ wishlistCount: number }>([
      { $match: { _id: userId } },
      {
        $project: {
          _id: 0,
          wishlistCount: { $size: { $ifNull: ["$wishlist", []] } },
        },
      },
    ])
    .toArray();
  return row?.wishlistCount ?? 0;
}

export async function aggregateSellerListingCounts(
  sellerId: ObjectId
): Promise<ListingStatusCounts> {
  const rows = await listingsCollection()
    .aggregate<{ _id: string; count: number }>([
      { $match: { sellerId, isDeleted: { $ne: true } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $project: { _id: 1, count: 1 } },
    ])
    .toArray();

  const counts: ListingStatusCounts = { active: 0, pending: 0, sold: 0 };
  for (const row of rows) {
    if (row._id === "active" || row._id === "pending" || row._id === "sold") {
      counts[row._id] = row.count;
    }
  }
  return counts;
}

export interface SellerOrderTotalsAggregate {
  totalOrders: number;
  revenueHeldEscrow: number;
  revenueReleased: number;
  pendingShipments: number;
}

export async function aggregateSellerOrderTotals(
  sellerId: ObjectId
): Promise<SellerOrderTotalsAggregate> {
  const [row] = await ordersCollection()
    .aggregate<SellerOrderTotalsAggregate & { _id: null }>([
      { $match: { sellerId } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          revenueHeldEscrow: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "paid"] },
                    { $eq: ["$escrowStatus", "held"] },
                    {
                      $not: [
                        { $in: ["$status", ["cancelled", "refunded"]] },
                      ],
                    },
                  ],
                },
                "$sellerPayoutAmount",
                0,
              ],
            },
          },
          revenueReleased: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "paid"] },
                    { $eq: ["$escrowStatus", "released"] },
                  ],
                },
                "$sellerPayoutAmount",
                0,
              ],
            },
          },
          pendingShipments: {
            $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          totalOrders: 1,
          revenueHeldEscrow: 1,
          revenueReleased: 1,
          pendingShipments: 1,
        },
      },
    ])
    .toArray();

  return {
    totalOrders: row?.totalOrders ?? 0,
    revenueHeldEscrow: row?.revenueHeldEscrow ?? 0,
    revenueReleased: row?.revenueReleased ?? 0,
    pendingShipments: row?.pendingShipments ?? 0,
  };
}

export async function aggregateSellerMonthlyRevenue(
  sellerId: ObjectId,
  windowStart: Date
): Promise<{ month: string; revenue: number }[]> {
  return ordersCollection()
    .aggregate<{ month: string; revenue: number }>([
      {
        $match: {
          sellerId,
          createdAt: { $gte: windowStart },
          paymentStatus: "paid",
          status: { $nin: ["cancelled", "refunded"] },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          revenue: { $sum: "$sellerPayoutAmount" },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", revenue: 1 } },
    ])
    .toArray();
}

export async function aggregateAdminTotalUsers(): Promise<number> {
  const [row] = await usersCollection()
    .aggregate<{ total: number }>([{ $count: "total" }])
    .toArray();
  return row?.total ?? 0;
}

export async function aggregateAdminApprovedSellers(): Promise<number> {
  const [row] = await usersCollection()
    .aggregate<{ total: number }>([
      { $match: { role: "seller", sellerStatus: "approved" } },
      { $count: "total" },
    ])
    .toArray();
  return row?.total ?? 0;
}

export async function aggregateAdminPendingSellerApps(): Promise<number> {
  const [row] = await applicationsCollection()
    .aggregate<{ total: number }>([
      { $match: { status: "pending" } },
      { $count: "total" },
    ])
    .toArray();
  return row?.total ?? 0;
}

export async function aggregateAdminListingStatusDistribution(): Promise<ListingStatusCounts> {
  const rows = await listingsCollection()
    .aggregate<{ _id: string; count: number }>([
      { $match: { isDeleted: { $ne: true } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $project: { _id: 1, count: 1 } },
    ])
    .toArray();

  const counts: ListingStatusCounts = { active: 0, pending: 0, sold: 0 };
  for (const row of rows) {
    if (row._id === "active" || row._id === "pending" || row._id === "sold") {
      counts[row._id] = row.count;
    }
  }
  return counts;
}

export interface AdminOrderTotalsAggregate {
  totalOrders: number;
  gmv: number;
  commissionRevenue: number;
}

/**
 * Platform order totals. `totalOrders` counts every order ever created;
 * `gmv` and `commissionRevenue` exclude cancelled and refunded orders and
 * are aggregated separately (BR-014).
 */
export async function aggregateAdminOrderTotals(): Promise<AdminOrderTotalsAggregate> {
  const [row] = await ordersCollection()
    .aggregate<AdminOrderTotalsAggregate & { _id: null }>([
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          gmv: {
            $sum: {
              $cond: [ELIGIBLE_PAID_ORDER_CONDITION, "$amount", 0],
            },
          },
          commissionRevenue: {
            $sum: {
              $cond: [
                ELIGIBLE_PAID_ORDER_CONDITION,
                { $ifNull: ["$commissionAmount", 0] },
                0,
              ],
            },
          },
        },
      },
      { $project: { _id: 0, totalOrders: 1, gmv: 1, commissionRevenue: 1 } },
    ])
    .toArray();

  return {
    totalOrders: row?.totalOrders ?? 0,
    gmv: row?.gmv ?? 0,
    commissionRevenue: row?.commissionRevenue ?? 0,
  };
}

export async function aggregateAdminMonthlyOrders(
  windowStart: Date
): Promise<MonthlyCountPoint[]> {
  return ordersCollection()
    .aggregate<MonthlyCountPoint>([
      { $match: { createdAt: { $gte: windowStart } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", count: 1 } },
    ])
    .toArray();
}

export async function aggregateAdminMonthlyListings(
  windowStart: Date
): Promise<MonthlyCountPoint[]> {
  return listingsCollection()
    .aggregate<MonthlyCountPoint>([
      {
        $match: {
          isDeleted: { $ne: true },
          createdAt: { $gte: windowStart },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", count: 1 } },
    ])
    .toArray();
}

/**
 * Monthly platform GMV (paid order value excluding cancelled and refunded
 * orders) for the selected window.
 */
export async function aggregateAdminMonthlyRevenue(
  windowStart: Date
): Promise<MonthlyRevenuePoint[]> {
  return ordersCollection()
    .aggregate<MonthlyRevenuePoint>([
      {
        $match: {
          createdAt: { $gte: windowStart },
          paymentStatus: "paid",
          status: { $nin: ["cancelled", "refunded"] },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$createdAt",
              timezone: "UTC",
            },
          },
          revenue: { $sum: "$amount" },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", revenue: 1 } },
    ])
    .toArray();
}

export async function aggregatePopularCategories(): Promise<
  PopularCategoryPoint[]
> {
  const rows = await listingsCollection()
    .aggregate<{
      categoryId: ObjectId;
      count: number;
      name?: string | null;
    }>([
      { $match: { isDeleted: { $ne: true } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: POPULAR_CATEGORY_LIMIT },
      {
        $lookup: {
          from: COLLECTIONS.CATEGORIES,
          localField: "_id",
          foreignField: "_id",
          as: "category",
        },
      },
      {
        $project: {
          _id: 0,
          categoryId: "$_id",
          count: 1,
          name: {
            $ifNull: [{ $arrayElemAt: ["$category.name", 0] }, "Uncategorised"],
          },
        },
      },
    ])
    .toArray();

  return rows.map((row) => ({
    categoryId: row.categoryId.toHexString(),
    name: row.name ?? "Uncategorised",
    count: row.count,
  }));
}

/**
 * Monthly seller application decisions: approved vs rejected counts bucketed
 * by review month (falling back to submission month for legacy records).
 */
export async function aggregateApprovalTrends(
  windowStart: Date
): Promise<ApprovalTrendPoint[]> {
  return applicationsCollection()
    .aggregate<ApprovalTrendPoint>([
      { $match: { status: { $in: ["approved", "rejected"] } } },
      {
        $addFields: {
          resolvedAt: { $ifNull: ["$reviewedAt", "$createdAt"] },
        },
      },
      { $match: { resolvedAt: { $gte: windowStart } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$resolvedAt",
              timezone: "UTC",
            },
          },
          approved: {
            $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] },
          },
          rejected: {
            $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] },
          },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          month: "$_id",
          approved: 1,
          rejected: 1,
        },
      },
    ])
    .toArray();
}
