# Cadence System Architecture

This document describes Cadence's system topology, monorepo structure, security controls, replaceable provider abstraction layer, and PostgreSQL/Prisma data model (`29` models, `18` enums).

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Browser / Client (@cadence/web — React 18 + Vite 6 + Tailwind)"]
    UI["Pages, Layouts & Context"]
    WS["Browser Web Speech API (optional fallback)"]
    API_CLIENT["REST API Client (VITE_API_BASE_URL)"]
  end

  subgraph API["Backend Server (@cadence/api — Express 4 + TypeScript)"]
    MW["Helmet, CORS, JSON/Raw Body, Rate Limiter"]
    AUTH["requireAuth / requireRole (JWT + RBAC)"]
    ROUTES["/api/v1/* Routers"]
    SERVICES["Core Services (assessment.service, gamification.service, helpers)"]
    PROVIDERS["Provider Layer (src/providers/*)"]
    ERR["errorHandler (AppError, Zod, Prisma, SystemErrorLog)"]
  end

  subgraph Data["Persistence Layer"]
    PG[("PostgreSQL 16 (Prisma 5 ORM)")]
    DISK["Local Uploads (./uploads) or S3"]
  end

  subgraph External["Optional External Providers (Server-Side Keys Only)"]
    OAI["OpenAI API (Chat, Whisper STT, TTS)"]
    AZ["Azure Speech (Phoneme Pronunciation)"]
    GOOG["Google OAuth tokeninfo"]
    PAY["Stripe / Razorpay (Checkout + Webhooks)"]
    SMTP["SMTP Mail Server"]
  end

  UI --> API_CLIENT
  WS -.-> UI
  API_CLIENT -->|"HTTPS / JSON + Bearer JWT"| MW
  MW --> AUTH --> ROUTES --> SERVICES
  ROUTES --> PROVIDERS
  SERVICES --> PG
  PROVIDERS --> DISK
  PROVIDERS -->|"503 if unset"| OAI
  PROVIDERS -->|"available: false if unset"| AZ
  PROVIDERS -->|"503 if unset"| GOOG
  PROVIDERS -->|"503 if unset"| PAY
  PROVIDERS -.-> SMTP
  ROUTES --> ERR --> PG
```

### Request Flow Principles
1. **Strict Client/Server Boundary:** No third-party secret keys exist in `apps/web`. The only public Vite variables are `VITE_API_BASE_URL` and optional `VITE_GOOGLE_CLIENT_ID`.
2. **Fail-Fast Env Validation:** `apps/api/src/config/env.ts` validates all environment variables via Zod on boot and exits immediately on invalid required settings (`DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`).
3. **Explicit Integration Disclosure:** `getIntegrationStatus()` exposes boolean configuration flags (never raw keys) so the frontend can disable unavailable buttons or offer browser-native fallbacks transparently.

---

## 2. Monorepo Layout

```text
/home/antigravity/cadence/
├── apps/
│   ├── api/                        # @cadence/api — Express + Prisma backend
│   │   ├── prisma/
│   │   │   ├── schema.prisma       # 29 models, 18 enums (PostgreSQL)
│   │   │   ├── migrations/         # Committed Prisma migrations (e.g., 20261226024315_init)
│   │   │   └── seed.ts             # Idempotent seed (users, courses, lessons, vocab, roleplays, achievements)
│   │   ├── src/
│   │   │   ├── config/env.ts       # Zod-validated env + getIntegrationStatus()
│   │   │   ├── lib/                # crypto.ts, errors.ts, logger.ts, prisma.ts
│   │   │   ├── middleware/         # auth.ts, errorHandler.ts, rateLimit.ts
│   │   │   ├── providers/          # ai, stt, tts, pronunciation, google-auth, payment, storage
│   │   │   ├── routes/             # Express routers + helpers.ts (asyncHandler, sanitizeUser, roadmap)
│   │   │   └── services/           # assessment.service.ts, gamification.service.ts
│   │   ├── tests/                  # Vitest + Supertest suites
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── web/                        # @cadence/web — React 18 + Vite 6 + Tailwind
│       ├── index.html
│       ├── vite.config.ts          # Dev server :5173, proxy /api -> http://localhost:4000
│       ├── tailwind.config.js
│       ├── postcss.config.js
│       ├── src/
│       │   ├── api/                # Typed fetch wrapper for /api/v1/*
│       │   ├── components/         # Reusable UI primitives
│       │   ├── context/            # Auth / app state providers
│       │   ├── layouts/            # Authenticated & public shells
│       │   ├── pages/              # Route views for all 16 modules
│       │   └── types/              # Shared TypeScript interfaces
│       ├── package.json
│       └── tsconfig.json
├── docs/                           # Architecture, API, integration, testing, deployment docs
├── docker-compose.yml              # Local PostgreSQL 16 service (cadence-postgres)
├── .env.example                    # Complete env variable template
└── package.json                    # Root npm workspace scripts
```

---

## 3. Security Architecture

| Layer | Implementation (`apps/api/src/`) | Key Details |
| --- | --- | --- |
| Password Hashing | `lib/crypto.ts` (`hashPassword`, `verifyPassword`) | Node `crypto.scryptSync` with per-user 16-byte random salt (`64`-byte derived key) and `timingSafeEqual` verification |
| Access Tokens | `lib/crypto.ts` (`signAccessToken`, `verifyAccessToken`) | Short-lived JWT (`JWT_ACCESS_TTL`, default `15m`), signed with `JWT_ACCESS_SECRET`, payload `{ sub, email, role, type: 'access' }` |
| Refresh Token Rotation | `lib/crypto.ts` + `RefreshToken` table | Opaque/JWT refresh tokens (`JWT_REFRESH_TTL`, default `30d`) signed with separate `JWT_REFRESH_SECRET`; only SHA-256 `tokenHash` is stored in PostgreSQL; supports revocation (`revokedAt`) |
| Password Reset Tokens | `PasswordResetToken` table | SHA-256 `tokenHash`, TTL (`PASSWORD_RESET_TTL_MINUTES`, default `30`), single-use `usedAt` timestamp |
| Authentication Middleware | `middleware/auth.ts` (`requireAuth`) | Validates `Authorization: Bearer <token>`, checks `type === 'access'`, verifies user exists and `isActive === true` on every request |
| Authorization (RBAC) | `middleware/auth.ts` (`requireRole`) | Enforces `UserRole` (`USER` vs `ADMIN`); returns `403 FORBIDDEN` when insufficient |
| Rate Limiting | `middleware/rateLimit.ts` (`createRateLimiter`) | Per-identity (`req.user?.id ?? req.ip`) sliding window buckets returning `429 RATE_LIMITED` with `retryAfterSec` |
| HTTP Security Headers & CORS | `helmet` + `cors` | Standard security headers; origin restricted to `CORS_ORIGIN` |
| Webhook Verification | `providers/payment.provider.ts` | Stripe uses `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`; Razorpay uses HMAC-SHA256 + `timingSafeEqual` |
| Input Validation | `zod` + `middleware/errorHandler.ts` | Schema errors return `400 VALIDATION_ERROR` with flattened field errors; Prisma `P2002` → `409 CONFLICT`, `P2025` → `404 NOT_FOUND` |
| Error Handling & Logging | `lib/errors.ts`, `middleware/errorHandler.ts` | Unhandled/5xx errors (excluding expected `503 INTEGRATION_NOT_CONFIGURED`) are logged to `SystemErrorLog`; stack traces are never leaked |
| Frontend Secrets | `apps/web` + `vite.config.ts` | Zero API secrets in client bundle; server-only credentials live exclusively in `apps/api/.env` |

> **Scaling Note on Rate Limiting:** `createRateLimiter` uses an in-memory `Map<string, Bucket>`. For multi-instance horizontal deployments, replace it with a Redis-backed limiter or enforce equivalent limits at the reverse proxy/API gateway.

---

## 4. Replaceable Provider Abstraction Layer

All external services are isolated behind thin modules under `apps/api/src/providers/` so vendors can be swapped without touching route handlers or React components:

| Module | Interface / Export | Default Adapter | Missing-Config Behavior |
| --- | --- | --- | --- |
| `ai.provider.ts` | `AIProvider` | `OpenAIProvider` (`OPENAI_CHAT_MODEL`, default `gpt-4o-mini`) | Throws `IntegrationNotConfiguredError` (`503`) |
| `stt.provider.ts` | `STTProvider` (`sttProvider`) | `OpenAIWhisperProvider` (`OPENAI_STT_MODEL`, default `whisper-1`) | Throws `IntegrationNotConfiguredError` (`503`) |
| `tts.provider.ts` | `TTSProvider` (`ttsProvider`) | `OpenAITTSProvider` (`OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE`) | Throws `IntegrationNotConfiguredError` (`503`) |
| `pronunciation.provider.ts` | `AzurePronunciationProvider` | Azure Speech REST API (phoneme granularity) | Returns `{ available: false, pronunciationScore: null, ... }` |
| `google-auth.provider.ts` | `verifyGoogleIdToken` | Google `oauth2.googleapis.com/tokeninfo` check (`aud`, `email_verified`) | Throws `IntegrationNotConfiguredError` (`503`) |
| `payment.provider.ts` | `createSubscriptionCheckout`, `verifyStripeWebhook`, `verifyRazorpayWebhook` | Stripe SDK / Razorpay REST + HMAC | Throws `IntegrationNotConfiguredError` (`503`) |
| `storage.provider.ts` | `savePermittedAudio` | Local filesystem (`LOCAL_STORAGE_DIR`) | If `STORAGE_PROVIDER=s3`, throws `IntegrationNotConfiguredError` (`503`) until `@aws-sdk/client-s3` `PutObject` is wired |

Every OpenAI and Azure call logs latency, model, token count, success boolean, and error code to `AIUsageLog`.

### Core Domain Services
- **`apps/api/src/services/assessment.service.ts`** — Deterministic rule-based speech analyzer (`FILLER_REGEX`, `MISTAKE_RULES` for common tense/article/preposition/subject-verb/vocabulary errors, WPM pace scoring, fluency/clarity/structure/overall score calculation, CEFR mapping). Explicitly sets `pronunciationScore: null` and `pronunciationStatus: 'PROVIDER_NOT_CONFIGURED'` unless Azure supplies phonetic scores.
- **`apps/api/src/services/gamification.service.ts`** — Timezone-aware daily streak computation (`getTodayDateString`, `awardXpAndStreak`), `XPTransaction` recording, and automatic achievement unlocking (`evaluateAchievements`).
- **`apps/api/src/routes/helpers.ts`** — Shared `asyncHandler`, `sanitizeUser`, `getFullUser`, daily quota reset (`getOrCreateSubscription`), `isEffectivePremium`, and `generatePersonalizedLearningPlan`.

---

## 5. Database Entity-Relationship Overview (29 Models)

```mermaid
erDiagram
  User ||--o| UserProfile : has
  User ||--o{ RefreshToken : owns
  User ||--o{ PasswordResetToken : requests
  User ||--o{ LearningGoal : sets
  User ||--o{ LearningAssessment : takes
  User ||--o{ LearningPlan : receives
  User ||--o{ LessonProgress : tracks
  User ||--o{ Conversation : starts
  User ||--o{ SpeakingSession : records
  User ||--o{ GrammarMistake : logs
  User ||--o{ SavedWord : saves
  User ||--o{ PronunciationAttempt : practices
  User ||--o{ IELTSAttempt : submits
  User ||--o{ DailyStreak : builds
  User ||--o{ XPTransaction : earns
  User ||--o{ UserAchievement : unlocks
  User ||--o{ Notification : receives
  User ||--o| Subscription : holds
  User ||--o{ Payment : makes
  User ||--o{ AIUsageLog : generates

  Course ||--o{ Lesson : contains
  Lesson ||--o{ LessonProgress : tracks

  RoleplayScenario ||--o{ Conversation : templates
  Conversation ||--o{ ConversationMessage : has
  Conversation ||--o{ SpeakingSession : links

  SpeakingSession ||--o| SpeechAssessment : evaluated_by
  SpeakingSession ||--o{ GrammarMistake : detects

  VocabularyWord ||--o{ SavedWord : saved_as
  Achievement ||--o{ UserAchievement : awarded_via
  Subscription ||--o{ Payment : billed_through
```

### Complete Table Catalog (Grouped by Domain)

| Domain | Prisma Models | Key Constraints / Notes |
| --- | --- | --- |
| Identity & Auth | `User`, `RefreshToken`, `PasswordResetToken` | Unique `email`, `googleSub`, `tokenHash`; cascades on user deletion |
| Profile & Onboarding | `UserProfile`, `LearningGoal`, `LearningAssessment`, `LearningPlan` | Unique `(userId, code)` on `LearningGoal`; `pronunciationScore` nullable |
| Curriculum | `Course`, `Lesson`, `LessonProgress` | Unique `slug` on `Course`/`Lesson`; unique `(userId, lessonId)`; `examples` and `exercises` stored as JSON |
| Conversations | `Conversation`, `ConversationMessage` | Supports `TEXT`, `VOICE_CALL`, `ROLEPLAY`, `IELTS`, `ONBOARDING` modes |
| Speaking & Mistakes | `SpeakingSession`, `SpeechAssessment`, `GrammarMistake` | 1:1 `SpeakingSession`↔`SpeechAssessment`; `pronunciationStatus` defaults to `PROVIDER_NOT_CONFIGURED` |
| Vocab & Pronunciation | `VocabularyWord`, `SavedWord`, `PronunciationAttempt` | Unique `word` and `(userId, vocabularyId)`; SM-2 fields (`masteryLevel`, `easeFactor`, `intervalDays`) |
| Practice Scenarios | `RoleplayScenario`, `IELTSAttempt` | 13 seeded roleplays; `IELTSAttempt.pronunciationBand` nullable |
| Gamification & Alerts | `DailyStreak`, `XPTransaction`, `Achievement`, `UserAchievement`, `Notification` | Unique `(userId, date)` on `DailyStreak` and `(userId, achievementId)` on `UserAchievement` |
| Billing | `Subscription`, `Payment` | Unique `userId` on `Subscription`; unique `externalSubscriptionId` / `externalPaymentId` for webhook idempotency |
| Ops & Monitoring | `AIUsageLog`, `SystemErrorLog` | Standalone error log; `AIUsageLog.userId` sets null on user delete |
