# Cadence Production Deployment Checklist

Use this guide to deploy `@cadence/api` and `@cadence/web` safely to production.

---

## 1. Infrastructure Overview

| Component | Recommended Production Target |
| --- | --- |
| **Database** | Managed PostgreSQL 16 (RDS, Cloud SQL, Neon, Supabase, Render Postgres) with TLS (`?sslmode=require`), automated daily backups, and point-in-time recovery |
| **API (`@cadence/api`)** | Containerized Node 22 service (Cloud Run, Fly.io, ECS, Railway, Render) behind HTTPS reverse proxy |
| **Web (`@cadence/web`)** | Static build (`apps/web/dist`) served via CDN/static host (Cloudflare Pages, Vercel, Netlify, S3 + CloudFront) |
| **Audio Storage** | Private S3-compatible bucket (see [AI_INTEGRATION_SETUP.md](AI_INTEGRATION_SETUP.md#5-object-storage-local-disk-vs-s3-compatible)) |
| **Rate Limiting (Multi-Replica)** | Replace in-memory `createRateLimiter` with Redis or edge gateway limits if running `> 1` API instance |

---

## 2. Production Environment Variables

Configure secrets via your cloud secret manager—never commit `.env` files.

### Required API Variables
```env
NODE_ENV=production
PORT=4000
APP_URL=https://app.your-domain.com
API_URL=https://api.your-domain.com
CORS_ORIGIN=https://app.your-domain.com

DATABASE_URL=postgresql://<user>:<password>@<host>:5432/<db>?schema=public&sslmode=require

# Generate two distinct secrets (minimum 32-48 random bytes each):
# openssl rand -base64 48
JWT_ACCESS_SECRET=<strong-random-secret-1>
JWT_REFRESH_SECRET=<strong-random-secret-2>
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
PASSWORD_RESET_TTL_MINUTES=30
```

### Optional Integration Variables (Set Only What You Enable)
- **OpenAI:** `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `OPENAI_STT_MODEL`, `OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE`
- **Azure Speech:** `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`
- **Google OAuth:** `GOOGLE_CLIENT_ID`
- **Payments:** `PAYMENT_PROVIDER` (`stripe` or `razorpay`) plus corresponding secret, webhook secret, and live price/plan IDs
- **Storage:** `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (after wiring `@aws-sdk/client-s3` in `storage.provider.ts`)
- **Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`

### Required Web Build Variables (Public Only)
```env
VITE_API_BASE_URL=https://api.your-domain.com/api/v1
VITE_GOOGLE_CLIENT_ID=<public-google-client-id-if-enabled>
```

---

## 3. HTTPS, CORS & Domain Checklist
- [ ] Terminate TLS 1.2+ on both `app.your-domain.com` and `api.your-domain.com` (redirect HTTP → HTTPS).
- [ ] Set `CORS_ORIGIN` to the exact production frontend origin (never `*` in production).
- [ ] Verify `helmet` security headers are present on API responses.
- [ ] Ensure your reverse proxy preserves the raw request body for `/api/v1/billing/webhooks/stripe` and `/api/v1/billing/webhooks/razorpay` (required for HMAC/Stripe signature checks).
- [ ] Set `maxBodySize` / upload limit appropriately for audio uploads (`multer`).

---

## 4. Database Migrations & Seed Safety

Run **committed** migrations only—never `prisma migrate dev` in production:

```bash
npm run db:generate
npm run db:deploy    # executes prisma migrate deploy
```

### Initial Seed & Admin Password Rotation (Critical)
Before running `npm run db:seed` against a new production database:
1. Override seed credentials in the one-time seed environment:
   ```env
   SEED_ADMIN_EMAIL=ops@your-domain.com
   SEED_ADMIN_PASSWORD=<strong-unique-generated-password>
   ```
2. **Do not** leave `admin@cadence.local` / `AdminChangeMe123!` or `learner@cadence.local` / `LearnerPass123!` active in production.
3. Rotate the admin password immediately after first login (and store credentials in a password manager).
4. Delete or deactivate any demo learner account unless intentionally kept for public sandbox testing.

---

## 5. Docker Build Reference (API)

Example multi-stage `Dockerfile` for `@cadence/api` (place at repo root when containerizing):

```dockerfile
# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
RUN npm ci
COPY apps/api ./apps/api
RUN npm --workspace @cadence/api run db:generate
RUN npm --workspace @cadence/api run build

# Stage 2: Runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
USER node
EXPOSE 4000
CMD ["sh", "-c", "npx --workspace @cadence/api prisma migrate deploy && node apps/api/dist/index.js"]
```

Build `@cadence/web` static assets:
```bash
VITE_API_BASE_URL=https://api.your-domain.com/api/v1 npm --workspace @cadence/web run build
# Deploy apps/web/dist/ to your CDN with SPA fallback to index.html
```

---

## 6. Webhook Registration & Verification

### Stripe
1. Register `https://api.your-domain.com/api/v1/billing/webhooks/stripe` in Live Mode.
2. Subscribe to `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`.
3. Store the live signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Send a test event from the Stripe Dashboard and confirm HTTP `200`.

### Razorpay
1. Register `https://api.your-domain.com/api/v1/billing/webhooks/razorpay` in Live Mode.
2. Enable subscription and payment lifecycle events.
3. Store the live secret in `RAZORPAY_WEBHOOK_SECRET`.
4. Verify HMAC-SHA256 validation passes on live test pings.

---

## 7. Monitoring, Logging & Alerting
- **Liveness/Readiness Probe:** Poll `GET /api/v1/health` (alert on non-200 or latency spike).
- **In-App Ops Logs:** Review `/api/v1/admin/ai-usage` (`AIUsageLog`) and `/api/v1/admin/errors` (`SystemErrorLog`) daily during launch week.
- **External Alerts:** Configure alerts for:
  - `5xx` error rate > 1%
  - `SystemErrorLog` entries with `severity: "CRITICAL"`
  - Sudden spikes in `AIUsageLog` `success: false` (`HTTP_429`, `HTTP_401`, quota exhaustion)
  - OpenAI / Azure spend thresholds in provider billing dashboards
  - Failed Stripe/Razorpay webhook deliveries
- **PII Hygiene:** Avoid logging raw bearer tokens, passwords, payment payloads, or full user audio transcripts in external stdout logs.

---

## 8. Backups & Disaster Recovery
- [ ] Enable automated daily PostgreSQL snapshots (minimum 14–30 day retention) and Point-in-Time Recovery (PITR).
- [ ] Test restoring a snapshot to a staging instance at least once before launch and periodically thereafter.
- [ ] Enable bucket versioning/lifecycle rules on S3 audio storage to honor user data deletion requests (GDPR/privacy compliance).
- [ ] Verify rollback procedure: deploy previous API image + verify schema migrations remain backward-compatible (prefer expand/contract migrations).

---

## 9. Final Pre-Launch Sign-Off
- [ ] `npm run typecheck`, `npm run test`, and `npm run build` pass cleanly in CI.
- [ ] Production `.env` contains zero placeholder secrets (`change-me-*`, `AdminChangeMe123!`, `LearnerPass123!`).
- [ ] Unconfigured optional integrations gracefully return `503 INTEGRATION_NOT_CONFIGURED` / `pronunciationScore: null`.
- [ ] Live SSL certificate, CORS, auth refresh rotation, and RBAC (`USER` blocked from `/api/v1/admin/*`) verified on production URLs.
- [ ] Smoke test completed for register → onboarding → lesson → speaking session → mistake notebook → admin login.
