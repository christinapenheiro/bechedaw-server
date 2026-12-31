import request from "supertest";
import { describe, expect, it } from "vitest";
import serverlessApp, { createApp } from "../src/app.js";
import type { Auth } from "../src/auth/betterAuth.js";
import { normalizeBaseUrl } from "../src/config/env.js";

let requestedUrl = "";

const authStub = {
  handler: async (request: Request) => {
    requestedUrl = request.url;
    return new Response(JSON.stringify({ reachedAuthHandler: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  },
} as unknown as Auth;

describe("createApp", () => {
  const app = createApp(authStub);

  it("provides a callable default Express app export for serverless platforms", () => {
    expect(typeof serverlessApp).toBe("function");
    expect(typeof serverlessApp.listen).toBe("function");
  });

  it("returns the root service envelope", async () => {
    const res = await request(app).get("/");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe("Bechedaw API is running");
    expect(res.body.data.service).toBe("bechedaw-server");
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.health).toBe("/health");
  });

  it("returns the health envelope", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe("bechedaw-server");
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.currency).toBe("BDT");
  });

  it("normalizes configured origins and allows the frontend origin via CORS", async () => {
    expect(normalizeBaseUrl("  https://bechedaw-client.example.vercel.app/  ")).toBe(
      "https://bechedaw-client.example.vercel.app"
    );

    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:3000");

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("returns the standard 404 envelope for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("routes /api/auth/* to the Better Auth handler before JSON parsing", async () => {
    const res = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email: "buyer@example.com", password: "Password123" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reachedAuthHandler: true });
    expect(new URL(requestedUrl).pathname).toBe("/api/auth/sign-in/email");
  });
});
