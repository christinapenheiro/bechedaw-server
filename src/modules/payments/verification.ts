export interface GatewayValidationExpectation {
  transactionId: string;
  amount: number;
  callbackAmount: number;
  valId: string;
}

export type GatewayValidationVerification =
  | {
      ok: true;
      bankTranId: string | null;
      sanitized: Record<string, unknown>;
    }
  | {
      ok: false;
      reason:
        | "amount_mismatch"
        | "invalid_status"
        | "transaction_mismatch"
        | "currency_mismatch"
        | "validation_id_mismatch";
    };

const ALLOWED_GATEWAY_FIELDS = [
  "status",
  "tran_id",
  "val_id",
  "amount",
  "currency",
  "bank_tran_id",
  "card_type",
  "card_brand",
  "card_category",
  "risk_level",
  "risk_title",
  "APIConnect",
] as const;

export function parseGatewayAmount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Keeps only non-sensitive, whitelisted SSLCommerz validation fields before
 * persisting the gateway response on the payment record.
 */
export function sanitizeGatewayResponse(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const key of ALLOWED_GATEWAY_FIELDS) {
    const value = raw[key];
    if (typeof value === "string") {
      sanitized[key] = value.slice(0, 300);
    } else if (typeof value === "number" || typeof value === "boolean") {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export function verifyGatewayValidation(
  validation: Record<string, unknown>,
  expected: GatewayValidationExpectation
): GatewayValidationVerification {
  if (
    Number.isFinite(expected.callbackAmount) === false ||
    expected.callbackAmount !== expected.amount
  ) {
    return { ok: false, reason: "amount_mismatch" };
  }

  const status =
    typeof validation.status === "string" ? validation.status.trim().toUpperCase() : "";
  if (status !== "VALID" && status !== "VALIDATED") {
    return { ok: false, reason: "invalid_status" };
  }

  if (validation.tran_id !== expected.transactionId) {
    return { ok: false, reason: "transaction_mismatch" };
  }

  if (
    typeof validation.currency !== "string" ||
    validation.currency.trim().toUpperCase() !== "BDT"
  ) {
    return { ok: false, reason: "currency_mismatch" };
  }

  const validationAmount = parseGatewayAmount(validation.amount);
  if (validationAmount === null || validationAmount !== expected.amount) {
    return { ok: false, reason: "amount_mismatch" };
  }

  if (
    typeof validation.val_id === "string" &&
    validation.val_id.trim().length > 0 &&
    validation.val_id.trim() !== expected.valId
  ) {
    return { ok: false, reason: "validation_id_mismatch" };
  }

  const bankTranId =
    typeof validation.bank_tran_id === "string" &&
    validation.bank_tran_id.trim().length > 0
      ? validation.bank_tran_id.trim().slice(0, 200)
      : null;

  return {
    ok: true,
    bankTranId,
    sanitized: sanitizeGatewayResponse(validation),
  };
}
