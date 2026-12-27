import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/response.js";
import {
  frontendFailUrl,
  handleGatewayAbort,
  handlePaymentSuccessCallback,
  initiateCheckout,
  listAdminTransactions,
  listMyPaymentHistory,
  processPaymentIpn,
} from "./service.js";
import type {
  AdminTransactionsQuery,
  InitiateCheckoutInput,
  MyPaymentHistoryQuery,
  SslcommerzCancelInput,
  SslcommerzFailInput,
  SslcommerzIpnInput,
} from "./validation.js";
import { sslcommerzSuccessSchema } from "./validation.js";

function requireUser(req: Request): AuthenticatedUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.", "UNAUTHORIZED");
  }
  return req.user;
}

export async function handleInitiateCheckout(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const result = await initiateCheckout(user, req.body as InitiateCheckoutInput);
  return sendSuccess(res, result, "Payment session initiated successfully", 201);
}

export async function handleGetMyPaymentHistory(
  req: Request,
  res: Response
): Promise<Response> {
  const user = requireUser(req);
  const page = await listMyPaymentHistory(
    user,
    req.query as unknown as MyPaymentHistoryQuery
  );
  return sendSuccess(
    res,
    page.items,
    "Payment history retrieved successfully",
    200,
    page.meta
  );
}

export async function handleListAdminTransactions(
  req: Request,
  res: Response
): Promise<Response> {
  const page = await listAdminTransactions(
    req.query as unknown as AdminTransactionsQuery
  );
  return sendSuccess(
    res,
    page.items,
    "Transactions retrieved successfully",
    200,
    page.meta
  );
}

export async function handleSuccessCallback(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = sslcommerzSuccessSchema.safeParse(req.body);
  if (!parsed.success) {
    console.warn("[payments] Rejected malformed success callback payload.");
    res.redirect(302, frontendFailUrl({ reason: "invalid_callback" }));
    return;
  }

  try {
    const redirectUrl = await handlePaymentSuccessCallback(parsed.data);
    res.redirect(302, redirectUrl);
  } catch (error) {
    console.error(
      "[payments] Unexpected success callback error:",
      error instanceof Error ? error.message : "unknown error"
    );
    res.redirect(302, frontendFailUrl({ reason: "processing_error" }));
  }
}

export async function handleFailCallback(
  req: Request,
  res: Response
): Promise<void> {
  const redirectUrl = await handleGatewayAbort(
    req.body as SslcommerzFailInput,
    "failed"
  );
  res.redirect(302, redirectUrl);
}

export async function handleCancelCallback(
  req: Request,
  res: Response
): Promise<void> {
  const redirectUrl = await handleGatewayAbort(
    req.body as SslcommerzCancelInput,
    "cancelled"
  );
  res.redirect(302, redirectUrl);
}

export async function handleIpn(req: Request, res: Response): Promise<Response> {
  await processPaymentIpn(req.body as SslcommerzIpnInput);
  return sendSuccess(res, { received: true }, "Payment notification processed");
}
