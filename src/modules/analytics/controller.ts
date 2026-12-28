import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response.js";
import {
  getAdminAnalyticsOverview,
  getBuyerAnalytics,
  getSellerAnalytics,
} from "./service.js";
import {
  parseAnalyticsMonths,
  type AnalyticsMonthsQuery,
} from "./validation.js";

export async function handleGetBuyerAnalytics(
  req: Request,
  res: Response
): Promise<void> {
  const data = await getBuyerAnalytics(req.user!);
  sendSuccess(res, data, "Buyer analytics loaded");
}

export async function handleGetSellerAnalytics(
  req: Request,
  res: Response
): Promise<void> {
  const query = req.query as unknown as AnalyticsMonthsQuery;
  const data = await getSellerAnalytics(req.user!, parseAnalyticsMonths(query));
  sendSuccess(res, data, "Seller analytics loaded");
}

export async function handleGetAdminAnalyticsOverview(
  req: Request,
  res: Response
): Promise<void> {
  const query = req.query as unknown as AnalyticsMonthsQuery;
  const data = await getAdminAnalyticsOverview(parseAnalyticsMonths(query));
  sendSuccess(res, data, "Admin analytics overview loaded");
}
