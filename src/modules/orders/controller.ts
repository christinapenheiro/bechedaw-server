import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  adminOverrideOrder,
  confirmBuyerDelivery,
  confirmSellerDelivery,
  decideRefund,
  getOrderDetail,
  listAdminOrders,
  listMyPurchases,
  listMySales,
  requestOrderRefund,
  shipOrder,
} from "./service.js";
import type {
  AdminOrderListQuery,
  AdminOrderOverrideInput,
  AdminRefundDecisionInput,
  MyOrdersQuery,
  OrderIdParam,
  RefundRequestInput,
  ShipOrderInput,
} from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleListMyPurchases(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await listMyPurchases(user, req.query as unknown as MyOrdersQuery);
  return sendSuccess(
    res,
    result.items,
    "Purchases retrieved successfully",
    200,
    result.meta
  );
}

export async function handleListMySales(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await listMySales(user, req.query as unknown as MyOrdersQuery);
  return sendSuccess(
    res,
    result.items,
    "Sales retrieved successfully",
    200,
    result.meta
  );
}

export async function handleGetOrder(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await getOrderDetail(user, id);
  return sendSuccess(res, order, "Order retrieved successfully");
}

export async function handleShipOrder(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await shipOrder(user, id, req.body as ShipOrderInput);
  return sendSuccess(res, order, "Order marked as shipped");
}

export async function handleConfirmSellerDelivery(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await confirmSellerDelivery(user, id);
  return sendSuccess(res, order, "Seller delivery confirmation recorded");
}

export async function handleConfirmBuyerDelivery(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await confirmBuyerDelivery(user, id);
  return sendSuccess(res, order, "Receipt confirmation recorded");
}

export async function handleRequestRefund(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await requestOrderRefund(
    user,
    id,
    req.body as RefundRequestInput
  );
  return sendSuccess(res, order, "Refund request submitted for admin review");
}

export async function handleListAdminOrders(
  req: Request,
  res: Response
): Promise<Response> {
  const result = await listAdminOrders(
    req.query as unknown as AdminOrderListQuery
  );
  return sendSuccess(
    res,
    result.items,
    "Orders retrieved successfully",
    200,
    result.meta
  );
}

export async function handleAdminOverrideOrder(
  req: Request,
  res: Response
): Promise<Response> {
  const admin = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const order = await adminOverrideOrder(
    admin,
    id,
    req.body as AdminOrderOverrideInput
  );
  return sendSuccess(res, order, "Order override applied successfully");
}

export async function handleAdminRefundDecision(
  req: Request,
  res: Response
): Promise<Response> {
  const admin = requireUser(req);
  const { id } = req.params as unknown as OrderIdParam;
  const result = await decideRefund(
    admin,
    id,
    req.body as AdminRefundDecisionInput
  );
  return sendSuccess(res, result, "Refund decision processed successfully");
}
