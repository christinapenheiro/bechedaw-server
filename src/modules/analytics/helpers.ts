import type {
  ApprovalTrendPoint,
  MonthlyCountPoint,
  MonthlyRevenuePoint,
} from "./types.js";

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatMonthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Returns chronological UTC month keys (oldest to newest) covering the
 * inclusive window ending in the month containing `now`.
 */
export function getMonthKeys(now: Date, months: number): string[] {
  const keys: string[] = [];
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    keys.push(formatMonthKey(new Date(Date.UTC(year, month - offset, 1))));
  }
  return keys;
}

/**
 * First instant (UTC) of the oldest month in the analytics window.
 * Aggregation `$match` filters use this as `createdAt: { $gte: windowStart }`.
 */
export function getWindowStart(now: Date, months: number): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1)
  );
}

export function fillMonthlyRevenue(
  monthKeys: string[],
  rows: { month: string; revenue: number }[]
): MonthlyRevenuePoint[] {
  const byMonth = new Map(rows.map((row) => [row.month, row.revenue]));
  return monthKeys.map((month) => ({
    month,
    revenue: roundMoney(byMonth.get(month) ?? 0),
  }));
}

export function fillMonthlyCounts(
  monthKeys: string[],
  rows: { month: string; count: number }[]
): MonthlyCountPoint[] {
  const byMonth = new Map(rows.map((row) => [row.month, row.count]));
  return monthKeys.map((month) => ({
    month,
    count: byMonth.get(month) ?? 0,
  }));
}

export function fillApprovalTrends(
  monthKeys: string[],
  rows: ApprovalTrendPoint[]
): ApprovalTrendPoint[] {
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  return monthKeys.map((month) => {
    const row = byMonth.get(month);
    return {
      month,
      approved: row?.approved ?? 0,
      rejected: row?.rejected ?? 0,
    };
  });
}
