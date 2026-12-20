import type { Db, MongoClient } from "mongodb";
import { describe, expect, it } from "vitest";
import { createAuth } from "../src/auth/betterAuth.js";

interface StubDbOptions {
  bannedUser?: boolean;
}

function createAuthWithStubDb(options: StubDbOptions = {}) {
  const fakeDb = {
    collection: (name: string) => {
      const base = { createIndex: async () => "ok" };
      if (name === "user") {
        return {
          ...base,
          findOne: async () => (options.bannedUser ? { isBanned: true } : null),
        };
      }
      return base;
    },
  } as unknown as Db;

  return createAuth(fakeDb, {} as MongoClient);
}

async function postJson(
  auth: ReturnType<typeof createAuth>,
  path: string,
  body: Record<string, unknown>
): Promise<Response> {
  return auth.handler(
    new Request(`http://localhost:5000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify(body),
    })
  );
}

describe("createAuth sign-up guards", () => {
  it("rejects admin self-registration with 422 before touching the database", async () => {
    const auth = createAuthWithStubDb();
    const response = await postJson(auth, "/sign-up/email", {
      name: "Sneaky Admin",
      email: "admin@example.com",
      password: "Password123",
      role: "admin",
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("DISALLOWED_ROLE");
  });

  it("rejects unknown roles with 422", async () => {
    const auth = createAuthWithStubDb();
    const response = await postJson(auth, "/sign-up/email", {
      name: "Unknown Role",
      email: "unknown@example.com",
      password: "Password123",
      role: "superadmin",
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("DISALLOWED_ROLE");
  });

  it("rejects weak passwords with 400 before touching the database", async () => {
    const auth = createAuthWithStubDb();
    const response = await postJson(auth, "/sign-up/email", {
      name: "Weak Password",
      email: "weak@example.com",
      password: "password",
      role: "user",
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("VALIDATION_ERROR");
  });

  it("rejects missing names with 400", async () => {
    const auth = createAuthWithStubDb();
    const response = await postJson(auth, "/sign-up/email", {
      name: "   ",
      email: "noname@example.com",
      password: "Password123",
      role: "user",
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("VALIDATION_ERROR");
  });
});

describe("createAuth sign-in ban check", () => {
  it("rejects a banned account with 403 ACCOUNT_BANNED", async () => {
    const auth = createAuthWithStubDb({ bannedUser: true });
    const response = await postJson(auth, "/sign-in/email", {
      email: "Banned@Example.com",
      password: "Password123",
    });

    expect(response.status).toBe(403);
    const body = (await response.json()) as { code?: string };
    expect(body.code).toBe("ACCOUNT_BANNED");
  });
});
