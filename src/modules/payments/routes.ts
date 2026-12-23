import { Router } from "express";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { requireRole } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  handleCancelCallback,
  handleFailCallback,
  handleInitiateCheckout,
  handleIpn,
  handleSuccessCallback,
} from "./controller.js";
import {
  initiateCheckoutSchema,
  sslcommerzCancelSchema,
  sslcommerzFailSchema,
  sslcommerzIpnSchema,
} from "./validation.js";

export const paymentsRouter = Router();

paymentsRouter.post(
  "/checkout/initiate",
  verifyJwt,
  verifyTokenSubject,
  loadActiveUser,
  requireRole("user", "seller"),
  validate({ body: initiateCheckoutSchema }),
  asyncHandler(handleInitiateCheckout)
);

// Gateway-facing redirect callbacks: no JWT, verified server-side against
// SSLCommerz before any payment/order state changes.
paymentsRouter.post("/sslcommerz/success", asyncHandler(handleSuccessCallback));

paymentsRouter.post(
  "/sslcommerz/fail",
  validate({ body: sslcommerzFailSchema }),
  asyncHandler(handleFailCallback)
);

paymentsRouter.post(
  "/sslcommerz/cancel",
  validate({ body: sslcommerzCancelSchema }),
  asyncHandler(handleCancelCallback)
);

paymentsRouter.post(
  "/sslcommerz/ipn",
  validate({ body: sslcommerzIpnSchema }),
  asyncHandler(handleIpn)
);
