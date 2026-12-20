import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { validate } from "../src/middleware/validate.js";
import { contactSchema } from "../src/modules/contact/validation.js";
import { updateProfileSchema } from "../src/modules/users/validation.js";

describe("validate middleware", () => {
  const bodySchema = z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters"),
    count: z.coerce.number().int().min(1).max(5),
  });

  const querySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  });

  const app = express();
  app.use(express.json());
  app.post("/items", validate({ body: bodySchema }), (req, res) => {
    res.json({ success: true, data: req.body });
  });
  app.get("/items", validate({ query: querySchema }), (req, res) => {
    res.json({ success: true, data: req.query });
  });
  app.use(errorHandler);

  it("replaces req.body with parsed and sanitized values", async () => {
    const res = await request(app)
      .post("/items")
      .send({ name: "  Widget  ", count: "3", extra: "strip-me" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { name: "Widget", count: 3 } });
  });

  it("returns a 400 validation envelope with field details for invalid body", async () => {
    const res = await request(app).post("/items").send({ name: "A", count: "9" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Validation failed",
        details: expect.arrayContaining([
          expect.objectContaining({ field: "name" }),
          expect.objectContaining({ field: "count" }),
        ]),
      },
    });
  });

  it("parses and replaces req.query with coerced values and defaults", async () => {
    const res = await request(app).get("/items?page=2&limit=5");

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ page: 2, limit: 5 });

    const defaultsRes = await request(app).get("/items");
    expect(defaultsRes.status).toBe(200);
    expect(defaultsRes.body.data).toEqual({ page: 1, limit: 12 });
  });

  it("rejects out-of-range query values", async () => {
    const res = await request(app).get("/items?limit=100");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe("limit");
  });
});

describe("request schemas", () => {
  it("strips nothing and rejects privileged fields on profile update", () => {
    expect(
      updateProfileSchema.safeParse({ name: "Updated", role: "admin" }).success
    ).toBe(false);
    expect(
      updateProfileSchema.safeParse({ sellerStatus: "approved" }).success
    ).toBe(false);
  });

  it("requires at least one profile field", () => {
    const result = updateProfileSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it("accepts a valid profile update", () => {
    const result = updateProfileSchema.safeParse({
      name: "  Updated Name  ",
      phone: "+8801700000000",
      profileImage: "https://example.com/avatar.png",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Updated Name",
        phone: "+8801700000000",
        profileImage: "https://example.com/avatar.png",
      });
    }
  });

  it("normalizes and validates contact input", () => {
    const valid = contactSchema.safeParse({
      name: "  Visitor  ",
      email: "  Visitor@Example.COM ",
      subject: "Question about listing",
      message: "Hello, I would like to know more about this item.",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("visitor@example.com");
      expect(valid.data.name).toBe("Visitor");
    }

    const invalid = contactSchema.safeParse({
      name: "",
      email: "not-an-email",
      subject: "Hi",
      message: "short",
    });
    expect(invalid.success).toBe(false);
  });
});
