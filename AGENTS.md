# Bechedaw server — agent notes

Express 5 + TypeScript (ESM) API for the Bechedaw marketplace. MongoDB via the
official driver; Better Auth owns identity. The Next.js client is the sibling
repo `../bechedaw-client`, which also holds all product/API docs — this repo has
no README or docs directory. The client fetches a JWT from `GET /api/auth/token`
and sends it as `Authorization: Bearer <token>`.

## Commands

- `npm run dev` — `tsx watch src/server.ts` (needs `.env` and a reachable MongoDB)
- `npm run typecheck` — `tsc --noEmit -p tsconfig.test.json`; this is the only check that includes `tests/`
- `npm test` — `vitest run`
- Single test file: `npx vitest run tests/rbac.test.ts`
- Single test case: `npx vitest run -t "rejects admin self-registration"`
- `npm run build` → `dist/`, then `npm start` runs `dist/server.js`
- No lint, formatter, or CI config exists. Verify with `npm run typecheck && npm test`.

## Conventions that differ from defaults

- NodeNext ESM: every relative import in TS source needs a `.js` extension
  (`import { env } from "./config/env.js"`). There are no path aliases.
- Zod 4 (`z.email()`, `z.strictObject`) and Express 5.
- Each feature is `src/modules/<name>/{routes,controller,service,repository,validation,types}.ts`.
  Mount new routers in `src/app.ts` under `/api/v1/...`.
- `createApp(auth)` takes the auth instance as an argument; it does not import a
  singleton. Tests exploit this by passing a stub.
- Success responses go through `sendSuccess` → `{ success, message, data, meta? }`.
  Throw `new ApiError(status, message, "CODE")`; `errorHandler` emits
  `{ success: false, error: { code, message, details? } }`.
- Wrap async handlers in `asyncHandler` or rejections bypass the error handler.
- Validate with `validate({ body | query | params })`. It rewrites request parts
  via `Object.defineProperty` because Express 5 exposes `req.query` as a getter.
  Use `.strictObject` where privileged fields (`role`, `sellerStatus`, `isBanned`)
  must be rejected rather than silently stripped.
- `src/config/env.ts` validates env at import time and throws if `MONGODB_URI`
  or `BETTER_AUTH_SECRET` is missing. Add new vars to its zod schema and to
  `.env.example` (and `vitest.config.ts` if tests need them).

## Auth and authorization

- Better Auth is mounted at `/api/auth/*splat` **before** `express.json()`; keep
  that order because it reads the raw request stream.
- Protected routes chain `verifyJwt` → `verifyTokenSubject` → `loadActiveUser` →
  `requireRole` / `requireApprovedSeller`. Authorize against the live `req.user`
  loaded from MongoDB, never JWT role claims — bans, suspensions, and role or
  seller-approval changes must take effect immediately.
- JWTs are EdDSA, issuer/audience = `BACKEND_URL`, 1h lifetime, and `sub` must be
  a 24-hex ObjectId. They are verified against `${BACKEND_URL}/api/auth/jwks`.
- The `user` collection is shared with Better Auth. Extra user fields must be
  declared in `src/auth/betterAuth.ts` `additionalFields`; mark fields users must
  not set as `input: false`. Only `role` is self-registrable, and `admin` is
  rejected — promote admins directly in MongoDB.
- The default `verifyJwt` uses a remote JWKS fetch, so route tests must inject
  `createTokenVerifier` / `createVerifyJwtMiddleware` (see `tests/verifyJwt.test.ts`).

## Data

- Collection names and all indexes live in `src/config/indexes.ts`.
  `ensureIndexes` runs on startup, so add indexes there, not ad hoc.
- Better Auth is configured with `transaction: env.MONGODB_TRANSACTIONS`
  (default `true`). Set `MONGODB_TRANSACTIONS=false` for standalone local
  MongoDB, which does not support transactions.

## Testing

- Tests are hermetic: no live MongoDB, JWKS, or email. `vitest.config.ts` supplies
  the test env, and suites stub `Db`/`Auth` or inject verifiers. Keep new tests
  dependency-free this way.
- Only `tests/**/*.test.ts` is collected.
- Resend is lazy: without `RESEND_API_KEY` the server still boots and
  `POST /api/v1/contact` returns `503 EMAIL_NOT_CONFIGURED`.

## Docs

Shared specs and the running progress log live in the client repo:
`../bechedaw-client/docs/` (`api_specification.md` is the endpoint contract;
`progress-log.md` records milestone status and decisions). When API behavior
changes, update those files per `../bechedaw-client/AGENTS.md`.
