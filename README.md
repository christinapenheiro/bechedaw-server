# Bechedaw.com — Server

**Project:** Bechedaw.com — Community Buy & Sell Marketplace for Pre-Owned Goods

## Purpose

Bechedaw.com is a community marketplace where people in Bangladesh can buy and sell pre-owned products safely. The platform supports three roles — **Buyer**, **Seller**, and **Admin** — with verified seller onboarding, moderated listings, secure BDT payments through SSLCommerz, escrow-based order fulfillment, reviews, notifications, analytics dashboards, and an AI shopping assistant.

This repository contains the **Express + TypeScript REST API** for Bechedaw.com.

## Live URLs

- **Live API:** https://bechedaw-server-omega-ten.vercel.app
- **API Health Check:** https://bechedaw-server-omega-ten.vercel.app/health
- **Live Web App:** https://bechedaw-client-lime.vercel.app
- **Server Repository:** https://github.com/christinapenheiro/bechedaw-server
- **Client Repository:** https://github.com/christinapenheiro/bechedaw-client

## Test Credentials

All three test accounts use the password **`Bechedaw123`** and are active on the deployed application.

| Role | Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Buyer (User)** | `buyer.test@bechedaw.com` | `Bechedaw123` | Can browse, use wishlist, checkout, place orders, request refunds, and leave reviews. |
| **Seller** | `seller.test@bechedaw.com` | `Bechedaw123` | Approved seller account; can manage listings and sales/delivery. |
| **Admin** | `admin.test@bechedaw.com` | `Bechedaw123` | Full admin access: moderation, users/sellers, orders, transactions, reviews, and analytics. |

> These accounts are for assignment/demo evaluation only.

## Key Features

- **Authentication & RBAC:** Better Auth with MongoDB adapter, JWT plugin (EdDSA), remote JWKS verification, live ban/suspension checks, and backend-enforced role/ownership guards.
- **Seller Onboarding & Verification:** Seller application submission, private NID storage with signed access, admin approval/rejection, and seller promotion/suspension/ban controls.
- **Listing Management & Moderation:** Approved-seller listing CRUD, dual approval/availability statuses, image uploads, soft delete, admin moderation, rejection reasons, and featured listing curation.
- **Public Discovery API:** Backend search/filter/sort/pagination for listings, featured listings, categories, public seller summaries, listing views with session deduplication, and safe DTO projections.
- **Wishlist:** Persistent buyer/seller wishlist with public-visibility filtering and accurate visible counts.
- **Checkout, Payments & Orders:** Server-authoritative BDT pricing, atomic 15-minute reservation locks, SSLCommerz session creation, server-side Validation API verification, idempotent order creation, and verified callback/IPN handling.
- **Escrow Fulfillment & Refunds:** Dual buyer/seller delivery confirmations, escrow release, refund requests, admin manual override, and automated SSLCommerz Refund API integration.
- **Reviews & Trust Scores:** Verified completed-order reviews, unique-per-order enforcement, seller rating aggregation, testimonials, and admin moderation.
- **Notifications:** Persistent in-app notifications for order, payment, moderation, refund, and admin account events, with unread counts and read endpoints.
- **Contact Us Email:** Rate-limited contact inquiry endpoint using Resend.
- **AI Shopping Assistant:** Backend-only Gemini integration grounded in real public listings, strict output parsing, no private-field exposure, timeout/fallback handling, retired-model fallback, and per-user/IP rate limiting.
- **Aggregation Analytics:** MongoDB aggregation pipelines for Buyer, Seller, and Admin dashboards (GMV vs. commission, escrow held vs. released, 6/12-month trends, categories, approvals).
- **Security Hardening:** Helmet headers, strict CORS allowlist, normalized deployment origins, cross-site production cookies, Zod validation, NoSQL-operator protection, rate limits, private storage URLs, and safe error envelopes.

## Tech Stack & npm Packages Used

**Runtime:** Node.js, Express 5, TypeScript, MongoDB, Better Auth, SSLCommerz, Cloudinary, Resend, Google Gemini

### Runtime Dependencies

| Package | Version | Purpose |
| :--- | :--- | :--- |
| `@better-auth/mongo-adapter` | `^1.7.31` | MongoDB adapter for Better Auth |
| `@google/genai` | `^3.12.0` | Google Gemini AI SDK for the Bechedaw Assistant |
| `better-auth` | `^1.7.31` | Authentication, sessions, and JWT plugin |
| `cloudinary` | `^2.12.0` | Public image uploads and private NID document storage |
| `cors` | `^2.8.6` | Cross-origin request handling |
| `dotenv` | `^18.0.10` | Environment variable loading |
| `express` | `^5.3.0` | HTTP server and REST API framework |
| `express-rate-limit` | `^8.7.6` | API rate limiting (AI, contact, uploads) |
| `helmet` | `^9.0.0` | HTTP security headers |
| `jose` | `^6.3.1` | JWT verification via remote JWKS |
| `mongodb` | `^7.10.1` | MongoDB driver, transactions, and aggregation pipelines |
| `multer` | `^2.5.0` | Multipart file upload handling |
| `resend` | `^6.50.0` | Transactional email delivery |
| `sslcommerz-lts` | `^1.2.0` | SSLCommerz payment session, validation, and refund integration |
| `zod` | `^4.6.7` | Request validation and environment schema validation |

### Development Dependencies

| Package | Version | Purpose |
| :--- | :--- | :--- |
| `@types/cors` | `^2.8.19` | CORS TypeScript types |
| `@types/express` | `^5.0.6` | Express TypeScript types |
| `@types/multer` | `^2.3.0` | Multer TypeScript types |
| `@types/node` | `^26.6.12` | Node.js TypeScript types |
| `@types/supertest` | `^7.2.1` | Supertest TypeScript types |
| `supertest` | `^7.3.2` | HTTP route testing |
| `tsx` | `^4.23.16` | TypeScript execution for development and scripts |
| `typescript` | `^7.1.2` | TypeScript compiler |
| `vitest` | `^5.1.2` | Unit and integration test runner |

## Environment Variables

Create `.env` from `.env.example` and provide the required values. Never commit `.env` or secrets.

Key variables:

```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000
BACKEND_URL=http://localhost:5000
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB_NAME=bechedaw
MONGODB_TRANSACTIONS=true
BETTER_AUTH_SECRET=replace-with-a-strong-32-byte-random-secret
SSLCOMMERZ_STORE_ID=your-sandbox-store-id
SSLCOMMERZ_STORE_PASSWORD=your-sandbox-store-password
SSLCOMMERZ_IS_LIVE=false
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-cloudinary-api-key
CLOUDINARY_API_SECRET=your-cloudinary-api-secret
RESEND_API_KEY=your-resend-api-key
SUPPORT_EMAIL=support@bechedaw.com
EMAIL_FROM=Bechedaw <noreply@bechedaw.com>
PLATFORM_COMMISSION_RATE=0
```

## Scripts

```bash
npm install
npm run dev        # Start development server with tsx watch
npm run typecheck  # TypeScript check including tests
npm run build      # Compile TypeScript to dist/
npm run start      # Start production server
npm test           # Run Vitest test suite
```
