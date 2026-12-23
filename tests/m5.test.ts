import { describe, expect, it } from "vitest";
import {
  buildFrontendUrl,
  frontendCancelUrl,
  frontendFailUrl,
  frontendSuccessUrl,
} from "../src/modules/payments/service.js";
import {
  initiateCheckoutSchema,
  sslcommerzCancelSchema,
  sslcommerzFailSchema,
  sslcommerzIpnSchema,
  sslcommerzSuccessSchema,
} from "../src/modules/payments/validation.js";
import {
  parseGatewayAmount,
  sanitizeGatewayResponse,
  verifyGatewayValidation,
} from "../src/modules/payments/verification.js";

const LISTING_ID = "507f1f77bcf86cd799439011";

const validCheckout = {
  listingId: LISTING_ID,
  shippingAddress: {
    recipientName: "Tariqul Islam",
    phone: "01700000000",
    address: "House 12, Road 5, Mirpur DOHS",
    city: "Dhaka",
  },
};

describe("M5 checkout initiate validation", () => {
  it("accepts a valid shipping payload and strips tampered client price fields", () => {
    const parsed = initiateCheckoutSchema.parse({
      ...validCheckout,
      amount: 1,
      price: 1,
      total_amount: "1.00",
    });

    expect(parsed).toEqual(validCheckout);
    expect("price" in parsed).toBe(false);
    expect("amount" in parsed).toBe(false);
  });

  it("validates listing id, recipient, phone, address and city", () => {
    expect(
      initiateCheckoutSchema.safeParse({ ...validCheckout, listingId: "bad-id" }).success
    ).toBe(false);
    expect(
      initiateCheckoutSchema.safeParse({
        ...validCheckout,
        shippingAddress: { ...validCheckout.shippingAddress, recipientName: "A" },
      }).success
    ).toBe(false);
    expect(
      initiateCheckoutSchema.safeParse({
        ...validCheckout,
        shippingAddress: { ...validCheckout.shippingAddress, phone: "12345" },
      }).success
    ).toBe(false);
    expect(
      initiateCheckoutSchema.safeParse({
        ...validCheckout,
        shippingAddress: { ...validCheckout.shippingAddress, address: "Road" },
      }).success
    ).toBe(false);
    expect(
      initiateCheckoutSchema.safeParse({
        ...validCheckout,
        shippingAddress: { ...validCheckout.shippingAddress, city: "" },
      }).success
    ).toBe(false);
  });

  it("accepts Bangladeshi phone formats with leading 0 or +880", () => {
    for (const phone of ["01700000000", "+8801700000000", "01312345678"]) {
      expect(
        initiateCheckoutSchema.safeParse({
          ...validCheckout,
          shippingAddress: { ...validCheckout.shippingAddress, phone },
        }).success
      ).toBe(true);
    }
  });
});

describe("M5 SSLCommerz callback validation", () => {
  it("requires tran_id, val_id, status and amount on success/IPN callbacks", () => {
    const base = {
      tran_id: "TXN-1",
      val_id: "VAL-1",
      status: "VALID",
      amount: "28500.00",
      currency: "BDT",
      extra_gateway_field: "ignored",
    };

    expect(sslcommerzSuccessSchema.safeParse(base).success).toBe(true);
    expect(sslcommerzIpnSchema.safeParse({ ...base, amount: 28500 }).success).toBe(true);
    expect(sslcommerzSuccessSchema.safeParse({ ...base, val_id: "" }).success).toBe(false);
    expect(sslcommerzSuccessSchema.safeParse({ ...base, tran_id: "" }).success).toBe(false);
    expect(sslcommerzSuccessSchema.safeParse({ ...base, status: "" }).success).toBe(false);
    expect(sslcommerzSuccessSchema.safeParse({ ...base, amount: "" }).success).toBe(false);
  });

  it("requires tran_id on fail and cancel callbacks", () => {
    expect(
      sslcommerzFailSchema.safeParse({ tran_id: "TXN-1", error: "Declined" }).success
    ).toBe(true);
    expect(sslcommerzFailSchema.safeParse({ error: "Declined" }).success).toBe(false);
    expect(sslcommerzCancelSchema.safeParse({ tran_id: "TXN-1" }).success).toBe(true);
    expect(sslcommerzCancelSchema.safeParse({}).success).toBe(false);
  });
});

describe("M5 gateway amount and validation checks", () => {
  it("parses positive gateway amounts strictly", () => {
    expect(parseGatewayAmount("28500.00")).toBe(28500);
    expect(parseGatewayAmount(1500.5)).toBe(1500.5);
    expect(parseGatewayAmount(" 99 ")).toBe(99);
    expect(parseGatewayAmount("")).toBeNull();
    expect(parseGatewayAmount("abc")).toBeNull();
    expect(parseGatewayAmount("-10")).toBeNull();
    expect(parseGatewayAmount("0")).toBeNull();
    expect(parseGatewayAmount("1e3")).toBeNull();
    expect(parseGatewayAmount(Number.NaN)).toBeNull();
    expect(parseGatewayAmount(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("accepts VALID/VALIDATED responses only when tran_id, BDT currency and amount match", () => {
    const expected = {
      transactionId: "TXN-ABC",
      amount: 28500,
      callbackAmount: 28500,
      valId: "VAL-123",
    };
    const baseValidation = {
      status: "VALID",
      tran_id: "TXN-ABC",
      val_id: "VAL-123",
      amount: "28500.00",
      currency: "BDT",
      bank_tran_id: "BANK123",
      card_type: "VISA",
      store_passwd: "must-not-be-stored",
      card_no: "411111******1111",
    };

    const valid = verifyGatewayValidation(baseValidation, expected);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.bankTranId).toBe("BANK123");
      expect(valid.sanitized).toMatchObject({
        status: "VALID",
        tran_id: "TXN-ABC",
        val_id: "VAL-123",
        amount: "28500.00",
        currency: "BDT",
        bank_tran_id: "BANK123",
        card_type: "VISA",
      });
      expect(valid.sanitized).not.toHaveProperty("store_passwd");
      expect(valid.sanitized).not.toHaveProperty("card_no");
    }

    expect(
      verifyGatewayValidation({ ...baseValidation, status: "VALIDATED" }, expected).ok
    ).toBe(true);
  });

  it("rejects tampered amounts, wrong status, wrong transaction, currency or val_id", () => {
    const expected = {
      transactionId: "TXN-ABC",
      amount: 28500,
      callbackAmount: 28500,
      valId: "VAL-123",
    };
    const baseValidation = {
      status: "VALID",
      tran_id: "TXN-ABC",
      val_id: "VAL-123",
      amount: "28500.00",
      currency: "BDT",
    };

    expect(
      verifyGatewayValidation(baseValidation, { ...expected, callbackAmount: 1 })
    ).toEqual({ ok: false, reason: "amount_mismatch" });
    expect(
      verifyGatewayValidation({ ...baseValidation, status: "INVALID_TRANSACTION" }, expected)
    ).toEqual({ ok: false, reason: "invalid_status" });
    expect(
      verifyGatewayValidation({ ...baseValidation, status: "FAILED" }, expected)
    ).toEqual({ ok: false, reason: "invalid_status" });
    expect(
      verifyGatewayValidation({ ...baseValidation, tran_id: "TXN-OTHER" }, expected)
    ).toEqual({ ok: false, reason: "transaction_mismatch" });
    expect(
      verifyGatewayValidation({ ...baseValidation, currency: "USD" }, expected)
    ).toEqual({ ok: false, reason: "currency_mismatch" });
    expect(
      verifyGatewayValidation({ ...baseValidation, amount: "28499.00" }, expected)
    ).toEqual({ ok: false, reason: "amount_mismatch" });
    expect(
      verifyGatewayValidation({ ...baseValidation, val_id: "VAL-OTHER" }, expected)
    ).toEqual({ ok: false, reason: "validation_id_mismatch" });
  });

  it("keeps validation responses sanitized to whitelisted fields", () => {
    expect(
      sanitizeGatewayResponse({
        status: "VALID",
        tran_id: "TXN-ABC",
        store_passwd: "secret",
        unknown: "value",
        risk_level: "0",
      })
    ).toEqual({ status: "VALID", tran_id: "TXN-ABC", risk_level: "0" });
  });
});

describe("M5 frontend redirect URLs", () => {
  it("builds explicit redirects under FRONTEND_URL with encoded query params", () => {
    expect(frontendSuccessUrl("order-1", "TXN ABC")).toBe(
      "http://localhost:3000/checkout/success?orderId=order-1&transactionId=TXN+ABC"
    );
    expect(frontendFailUrl({ reason: "verification_failed", listingId: LISTING_ID })).toBe(
      `http://localhost:3000/checkout/fail?reason=verification_failed&listingId=${LISTING_ID}`
    );
    expect(frontendCancelUrl({ reason: "payment_cancelled" })).toBe(
      "http://localhost:3000/checkout/cancel?reason=payment_cancelled"
    );
    expect(
      buildFrontendUrl("/checkout/fail", { reason: "x", transactionId: "", listingId: undefined })
    ).toBe("http://localhost:3000/checkout/fail?reason=x");
  });
});
