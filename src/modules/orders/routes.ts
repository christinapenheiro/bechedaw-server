import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireApprovedSeller, requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleAdminOverrideOrder,
  handleAdminRefundDecision,
  handleConfirmBuyerDelivery,
  handleConfirmSellerDelivery,
  handleGetOrder,
  handleListAdminOrders,
  handleListMyPurchases,
  handleListMySales,
  handleRequestRefund,
  handleShipOrder,
} from "./controller.js";
import {
  adminOrderListQuerySchema,
  adminOrderOverrideSchema,
  adminRefundDecisionSchema,
  myOrdersQuerySchema,
  orderIdParamSchema,
  refundRequestSchema,
  shipOrderSchema,
} from "./validation.js";

export const ordersRouter = Router();

ordersRouter.use(verifyJwt, verifyTokenSubject, loadActiveUser);

ordersRouter.get(
  "/my-purchases",
  requireRole("user", "seller"),
  validate({ query: myOrdersQuerySchema }),
  asyncHandler(handleListMyPurchases)
);

ordersRouter.get(
  "/my-sales",
  requireRole("seller"),
  requireApprovedSeller,
  validate({ query: myOrdersQuerySchema }),
  asyncHandler(handleListMySales)
);

ordersRouter.get(
  "/:id",
  requireRole("user", "seller", "admin"),
  validate({ params: orderIdParamSchema }),
  asyncHandler(handleGetOrder)
);

ordersRouter.patch(
  "/:id/ship",
  requireRole("seller"),
  requireApprovedSeller,
  validate({ params: orderIdParamSchema, body: shipOrderSchema }),
  asyncHandler(handleShipOrder)
);

ordersRouter.patch(
  "/:id/seller-deliver",
  requireRole("seller"),
  requireApprovedSeller,
  validate({ params: orderIdParamSchema }),
  asyncHandler(handleConfirmSellerDelivery)
);

ordersRouter.patch(
  "/:id/buyer-deliver",
  requireRole("user", "seller"),
  validate({ params: orderIdParamSchema }),
  asyncHandler(handleConfirmBuyerDelivery)
);

ordersRouter.post(
  "/:id/refund-request",
  requireRole("user", "seller"),
  validate({ params: orderIdParamSchema, body: refundRequestSchema }),
  asyncHandler(handleRequestRefund)
);

export const adminOrdersRouter = Router();

adminOrdersRouter.use(
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("admin")
);

adminOrdersRouter.get(
  "/",
  validate({ query: adminOrderListQuerySchema }),
  asyncHandler(handleListAdminOrders)
);

adminOrdersRouter.patch(
  "/:id/override",
  validate({ params: orderIdParamSchema, body: adminOrderOverrideSchema }),
  asyncHandler(handleAdminOverrideOrder)
);

adminOrdersRouter.patch(
  "/:id/refund-decision",
  validate({ params: orderIdParamSchema, body: adminRefundDecisionSchema }),
  asyncHandler(handleAdminRefundDecision)
);
