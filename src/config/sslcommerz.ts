import { createRequire } from "node:module";
import { env } from "./env.js";
import { ApiError } from "../utils/ApiError.js";

const GATEWAY_TIMEOUT_MS = 15_000;

interface SslcommerzClient {
  init(payload: Record<string, unknown>): Promise<unknown>;
  validate(payload: { val_id: string }): Promise<unknown>;
  initiateRefund(payload: {
    refund_amount: number | string;
    refund_remarks?: string;
    bank_tran_id: string;
    refe_id: string;
  }): Promise<unknown>;
}

type SslcommerzClientConstructor = new (
  storeId: string,
  storePassword: string,
  live?: boolean
) => SslcommerzClient;

const require = createRequire(import.meta.url);
let cachedClientConstructor: SslcommerzClientConstructor | null = null;

/**
 * sslcommerz-lts ships without TypeScript declarations and is CommonJS-only.
 * Load it through createRequire with an explicit local type so the build does
 * not depend on ambient .d.ts files being picked up by the deployment compiler.
 */
function getClientConstructor(): SslcommerzClientConstructor {
  if (cachedClientConstructor) return cachedClientConstructor;

  const loaded: unknown = require("sslcommerz-lts");
  const candidate =
    loaded && typeof loaded === "object" && "default" in loaded
      ? (loaded as { default?: unknown }).default
      : loaded;

  if (typeof candidate !== "function") {
    throw new ApiError(
      503,
      "Online payment is not configured. Please contact support.",
      "PAYMENT_GATEWAY_NOT_CONFIGURED"
    );
  }

  cachedClientConstructor = candidate as SslcommerzClientConstructor;
  return cachedClientConstructor;
}

export type SslcommerzValidationResult = Record<string, unknown>;

export function isSslcommerzConfigured(): boolean {
  return Boolean(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD);
}

function createClient(): SslcommerzClient {
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    throw new ApiError(
      503,
      "Online payment is not configured. Please contact support.",
      "PAYMENT_GATEWAY_NOT_CONFIGURED"
    );
  }
  const SslcommerzPayment = getClientConstructor();
  return new SslcommerzPayment(
    env.SSLCOMMERZ_STORE_ID,
    env.SSLCOMMERZ_STORE_PASSWORD,
    env.SSLCOMMERZ_IS_LIVE
  );
}

/**
 * The SDK does not expose request timeouts or abort signals, so guard the
 * network call with a soft timeout to avoid hanging checkout/callback requests.
 */
async function withGatewayTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ApiError(
              502,
              "The payment gateway did not respond in time. Please try again.",
              "PAYMENT_GATEWAY_ERROR"
            )
          );
        }, GATEWAY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractGatewayUrl(response: unknown): string | null {
  if (!response || typeof response !== "object") return null;
  const candidate = (response as { GatewayPageURL?: unknown }).GatewayPageURL;
  if (typeof candidate !== "string" || candidate.trim().length === 0) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "sslcommerz.com" && !parsed.hostname.endsWith(".sslcommerz.com")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Creates a hosted SSLCommerz checkout session and returns the validated
 * GatewayPageURL. Credentials never leave this module.
 */
export async function initiateSslcommerzSession(
  payload: Record<string, unknown>
): Promise<{ gatewayUrl: string }> {
  const client = createClient();

  let response: unknown;
  try {
    response = await withGatewayTimeout(client.init(payload));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error(
      "[payments] SSLCommerz session initiation failed:",
      error instanceof Error ? error.message : "gateway request error"
    );
    throw new ApiError(
      502,
      "We could not start secure payment right now. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  if (
    !response ||
    typeof response !== "object" ||
    (response as { status?: unknown }).status !== "SUCCESS"
  ) {
    const failedReason =
      response && typeof response === "object"
        ? (response as { failedreason?: unknown }).failedreason
        : undefined;
    console.error(
      "[payments] SSLCommerz session initiation rejected:",
      typeof failedReason === "string" && failedReason.trim().length > 0
        ? failedReason.slice(0, 200)
        : "unexpected gateway response"
    );
    throw new ApiError(
      502,
      "We could not start secure payment right now. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  const gatewayUrl = extractGatewayUrl(response);
  if (!gatewayUrl) {
    console.error("[payments] SSLCommerz did not return a trusted gateway URL.");
    throw new ApiError(
      502,
      "We could not start secure payment right now. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  return { gatewayUrl };
}

/**
 * Normalizes a Refund API response. Only a verified `success` status with a
 * non-empty gateway refund reference is accepted; all other shapes are failures.
 */
export function parseSslcommerzRefundResponse(
  response: unknown
): { ok: true; refundRefId: string } | { ok: false; reason: string } {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return { ok: false, reason: "invalid_response" };
  }
  const record = response as {
    status?: unknown;
    refund_ref_id?: unknown;
    errorReason?: unknown;
    failedreason?: unknown;
  };
  const status =
    typeof record.status === "string" ? record.status.trim().toLowerCase() : "";
  if (status !== "success") {
    const reason =
      typeof record.errorReason === "string" && record.errorReason.trim().length > 0
        ? record.errorReason.trim().slice(0, 200)
        : typeof record.failedreason === "string" && record.failedreason.trim().length > 0
          ? record.failedreason.trim().slice(0, 200)
          : "gateway_rejected";
    return { ok: false, reason };
  }

  const refundRefId =
    typeof record.refund_ref_id === "string" ? record.refund_ref_id.trim() : "";
  if (!refundRefId) {
    return { ok: false, reason: "missing_refund_reference" };
  }

  return { ok: true, refundRefId };
}

/**
 * Calls the SSLCommerz Refund API. Only a verified gateway success returns a
 * refund reference; callers must not mark payments/orders refunded otherwise.
 */
export async function initiateSslcommerzRefund(input: {
  bankTranId: string;
  refundAmount: number;
  refundRemarks: string;
  referenceId: string;
}): Promise<{ refundRefId: string }> {
  const client = createClient();

  let response: unknown;
  try {
    response = await withGatewayTimeout(
      client.initiateRefund({
        refund_amount: input.refundAmount,
        // The SDK concatenates these directly into a GET query string, so
        // percent-encode user/admin-supplied text before handing it over.
        refund_remarks: encodeURIComponent(input.refundRemarks.slice(0, 255)),
        bank_tran_id: encodeURIComponent(input.bankTranId),
        refe_id: encodeURIComponent(input.referenceId),
      })
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error(
      "[payments] SSLCommerz refund request failed:",
      error instanceof Error ? error.message : "gateway request error"
    );
    throw new ApiError(
      502,
      "The refund could not be processed by the payment gateway. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  const parsed = parseSslcommerzRefundResponse(response);
  if (!parsed.ok) {
    console.error(
      `[payments] SSLCommerz refund rejected (${parsed.reason.slice(0, 200)}).`
    );
    throw new ApiError(
      502,
      "The refund could not be processed by the payment gateway. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  return { refundRefId: parsed.refundRefId };
}

/**
 * Server-side verification using SSLCommerz's Validation API. The callback's
 * own `status`/`amount` fields are never trusted without this lookup.
 */
export async function validateSslcommerzTransaction(
  valId: string
): Promise<SslcommerzValidationResult> {
  const client = createClient();

  let response: unknown;
  try {
    response = await withGatewayTimeout(client.validate({ val_id: valId }));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error(
      "[payments] SSLCommerz validation request failed:",
      error instanceof Error ? error.message : "gateway request error"
    );
    throw new ApiError(
      502,
      "Payment verification is temporarily unavailable. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  if (!response || typeof response !== "object" || Array.isArray(response)) {
    console.error("[payments] SSLCommerz validation returned an invalid response.");
    throw new ApiError(
      502,
      "Payment verification is temporarily unavailable. Please try again.",
      "PAYMENT_GATEWAY_ERROR"
    );
  }

  return response as SslcommerzValidationResult;
}
