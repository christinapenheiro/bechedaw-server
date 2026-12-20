import express, { type Express } from "express";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
} from "jose";
import { ObjectId } from "mongodb";
import { errorHandler } from "../src/middleware/errorHandler.js";
import {
  createTokenVerifier,
  createVerifyJwtMiddleware,
  type TokenVerifier,
} from "../src/middleware/verifyJwt.js";
import { ApiError } from "../src/utils/ApiError.js";

const ISSUER = "http://localhost:5000";
const AUDIENCE = "http://localhost:5000";
const KID = "test-key";

interface SignOptions {
  sub?: string;
  issuer?: string;
  audience?: string;
  expiresIn?: number | string;
}

let verifier: TokenVerifier;
let signToken: (options?: SignOptions) => Promise<string>;
let app: Express;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
    extractable: true,
  });
  const publicJwk = await exportJWK(publicKey);
  const jwks = createLocalJWKSet({
    keys: [{ ...publicJwk, kid: KID, alg: "EdDSA", use: "sig" }],
  });

  verifier = createTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, getKey: jwks });

  signToken = async (options = {}) => {
    const jwt = new SignJWT({ role: "user", sellerStatus: null })
      .setProtectedHeader({ alg: "EdDSA", kid: KID })
      .setIssuer(options.issuer ?? ISSUER)
      .setAudience(options.audience ?? AUDIENCE)
      .setSubject(options.sub ?? new ObjectId().toHexString())
      .setIssuedAt();

    if (options.expiresIn !== undefined) {
      jwt.setExpirationTime(options.expiresIn);
    } else {
      jwt.setExpirationTime("5m");
    }

    return jwt.sign(privateKey);
  };

  app = express();
  app.get("/protected", createVerifyJwtMiddleware(verifier), (req, res) => {
    res.json({ success: true, data: { sub: req.auth?.sub, role: req.auth?.role } });
  });
  app.use(errorHandler);
});

describe("verifyAccessToken", () => {
  it("verifies a valid token and returns claims", async () => {
    const sub = new ObjectId().toHexString();
    const token = await signToken({ sub });

    const claims = await verifier(token);

    expect(claims.sub).toBe(sub);
    expect(claims.role).toBe("user");
    expect(claims.iss).toBe(ISSUER);
    expect(claims.aud).toBe(AUDIENCE);
  });

  it("rejects an expired token with 401 UNAUTHORIZED", async () => {
    const token = await signToken({
      expiresIn: Math.floor(Date.now() / 1000) - 60,
    });

    await expect(verifier(token)).rejects.toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
    });
  });

  it("rejects wrong issuer and wrong audience", async () => {
    const wrongIssuer = await signToken({ issuer: "http://evil.example.com" });
    const wrongAudience = await signToken({ audience: "http://evil.example.com" });

    await expect(verifier(wrongIssuer)).rejects.toBeInstanceOf(ApiError);
    await expect(verifier(wrongAudience)).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects tampered signatures and non-ObjectId subjects", async () => {
    const tampered = `${await signToken()}.tampered`;
    const badSubject = await signToken({ sub: "not-an-object-id" });

    await expect(verifier(tampered)).rejects.toMatchObject({ statusCode: 401 });
    await expect(verifier(badSubject)).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe("verifyJwt middleware", () => {
  it("returns 401 when the Authorization header is missing", async () => {
    const res = await request(app).get("/protected");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required.",
      },
    });
  });

  it("attaches verified claims and allows the request", async () => {
    const sub = new ObjectId().toHexString();
    const token = await signToken({ sub });

    const res = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { sub, role: "user" } });
  });

  it("returns 401 for a malformed token", async () => {
    const res = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
