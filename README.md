# Cadence — AI English Learning & Speaking Fluency Platform

**Cadence** is a full-stack, PostgreSQL-backed English learning and speaking fluency platform designed as a clean TypeScript monorepo (`apps/api` + `apps/web`). It combines structured grammar and career courses, an AI speaking tutor and voice coach, deterministic transcript analytics, mistake tracking, spaced-repetition vocabulary, real-world roleplay scenarios, IELTS speaking practice, gamification, billing adapters, and an admin operations console.

> **Honesty & Zero-Fake-Scores Principle:** Core platform workflows work out of the box with PostgreSQL. External AI, phonetic pronunciation, OAuth, and payment integrations **never fabricate scores or simulate payment success**—when unconfigured, they return an explicit HTTP `503 INTEGRATION_NOT_CONFIGURED` error (or `pronunciationScore: null` with `pronunciationStatus: "PROVIDER_NOT_CONFIGURED"` for phonetic assessment).

---

## Documentation Suite

| Document | Purpose |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System diagram, monorepo layout, security design, provider abstraction layer, and 29-model ER overview |
| [docs/API.md](docs/API.md) | Complete `/api/v1/*` REST API reference, error envelopes, RBAC, and integration behavior |
| [docs/AI_INTEGRATION_SETUP.md](docs/AI_INTEGRATION_SETUP.md) | Step-by-step setup for OpenAI Chat/Whisper/TTS, Azure Pronunciation, Google OAuth, Stripe, Razorpay, and S3 |
| [docs/TESTING.md](docs/TESTING.md) | Automated test commands and complete manual end-to-end QA checklist |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production deployment checklist, Docker build, migrations, webhooks, monitoring, and security hardening |

---

## Architecture Summary

- **Monorepo:** npm workspaces (`apps/api`, `apps/web`)
- **Backend (`@cadence/api`):** Express 4, TypeScript 5.7, Prisma 5 (`postgresql`), Zod validation, `jsonwebtoken`, `helmet`, `cors`, `multer`, Node `crypto` (`scrypt` + HMAC/timing-safe checks), `stripe` SDK
- **Frontend (`@cadence/web`):** React 18, TypeScript 5.7, Vite 6 (dev proxy `/api` → `http://localhost:4000`), Tailwind CSS 3, `lucide-react`
- **Database:** PostgreSQL 16 (Docker Compose locally; managed PostgreSQL in production), **29 Prisma models** and **18 enums** (`apps/api/prisma/schema.prisma`)
- **Provider Layer (`apps/api/src/providers/`):** Replaceable server-side adapters for AI chat, STT, TTS, phonetic pronunciation, Google OAuth, object storage, and Stripe/Razorpay payments

---

## Features Across All 16 Modules

1. **Authentication & Accounts** — Email/password registration and login (`scrypt` hashing), short-lived JWT access tokens + rotating hashed refresh tokens, password reset tokens, optional Google OAuth 2.0, RBAC (`USER` / `ADMIN`).
2. **11-Step Onboarding** — Captures profile, native language, timezone, preferred accent (`US`, `UK`, `INDIAN`, `AUSTRALIAN`, `CANADIAN`, `NEUTRAL`), learning goals, difficulties, career/personal goals, daily target minutes, reminders, mic consent, and initial assessment.
3. **Learner Dashboard** — Today's streak, XP, daily target progress, active learning plan, quick-launch tutor/roleplay/IELTS actions, and live server integration status (`integrations`).
4. **AI Tutor (Text Chat)** — Persistent `Conversation` and `ConversationMessage` history with contextual AI coaching, inline tips, token logging (`AIUsageLog`), and daily plan limits.
5. **Voice Call Mode** — Turn-based voice conversation with browser Web Speech fallback, server-side OpenAI Whisper STT (`/audio/transcriptions`), and OpenAI TTS (`/audio/speech`) when configured.
6. **Speaking Sessions & Deterministic Analysis** — Persisted `SpeakingSession` + `SpeechAssessment` with filler-word counting, hesitation detection, WPM pace scoring, sentence structure, grammar/vocabulary/fluency/clarity scores, CEFR estimate (`A1`–`C2`), strengths, and improvement tips.
7. **Grammar Mistake Notebook** — Automatic extraction of common grammar, tense, article, preposition, subject-verb, vocabulary, and word-order mistakes (`GrammarMistake`), with explanations, alternatives, revision flagging, practice count, and mastery status.
8. **Pronunciation Lab** — Word and sentence attempts (`PronunciationAttempt`), difficult-item tracking, transcript-level notes out of the box, and true phoneme-level scoring via Azure Cognitive Services Speech when configured.
9. **Structured Courses & Grammar Academy** — Seeded **2 courses** (`grammar-academy`, `professional-communication`) and **11 lessons** covering tenses, articles, prepositions, modals, active/passive voice, direct/indirect speech, subject-verb agreement, sentence construction, conditionals, common mistakes, and career STAR interviews.
10. **Vocabulary Builder & Spaced Repetition** — Seeded **18 vocabulary words** with IPA, meanings, examples, synonyms/antonyms, daily word support, and SM-2 style `SavedWord` review scheduling (`masteryLevel`, `easeFactor`, `intervalDays`, `nextReviewAt`).
11. **Personalized Learning Roadmap** — Dynamic `LearningPlan` generation tailored to level, daily target minutes, learning goals, and top recurring `GrammarMistake` categories.
12. **Real-World Roleplay Scenarios** — Seeded **13 scenarios** across Interview, Workplace, Public Speaking, Travel, Everyday, and Academic categories (including `isPremium` gating).
13. **IELTS Speaking Practice** — Part 1, Part 2 (cue cards), Part 3, and Full Mock attempts (`IELTSAttempt`) with band estimates explicitly labeled as practice estimates (not official IELTS scores) and `pronunciationBand: null` when Azure is unavailable.
14. **Progress, Gamification & Notifications** — `DailyStreak` tracking in the learner's timezone, `XPTransaction` ledger, **12 seeded achievements** (`Achievement` / `UserAchievement`), and in-app `Notification` feed.
15. **Subscriptions & Billing** — `FREE` (`10` AI messages/day, `5` voice min/day) vs `PREMIUM` (`1000` AI messages/day, `180` voice min/day; USD `$12/mo` or `$96/yr`, INR `₹499/mo` or `₹3,999/yr`), server-verified Stripe/Razorpay checkout and signed webhooks.
16. **Admin Operations Console** — Role-protected (`ADMIN`) management for users, courses/lessons/vocab/roleplays, subscriptions/payments, `AIUsageLog` latency/token/error analytics, and `SystemErrorLog` inspection.

---

## Integration Status Matrix

| Capability | Out of the Box? | Required Env Var(s) | Behavior When Unconfigured |
| --- | --- | --- | --- |
| PostgreSQL + Prisma ORM (29 models) | **Yes** | `DATABASE_URL` | API fails fast at startup if missing/invalid |
| Email/Password Auth, JWT, Refresh Rotation, RBAC | **Yes** | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | API fails fast at startup if `< 16` chars |
| Deterministic Speech, Filler, WPM & Mistake Analysis | **Yes** | None | Runs locally via `apps/api/src/services/assessment.service.ts` |
| Grammar Academy, Vocab (SM-2), Roadmap, Roleplay Catalog | **Yes** | None | Fully backed by PostgreSQL + Prisma seed |
| Gamification (XP, Streaks, 12 Achievements), Notifications | **Yes** | None | Fully backed by PostgreSQL |
| Admin Console, AI Usage Logs & Error Logs | **Yes** | None | Protected by `requireRole('ADMIN')` |
| Local Audio File Storage (consented recordings) | **Yes** | `STORAGE_PROVIDER=local` | Stores under `LOCAL_STORAGE_DIR` (`./uploads`) |
| OpenAI AI Tutor, Summaries & IELTS Examiner | No | `OPENAI_API_KEY` | Returns `503 INTEGRATION_NOT_CONFIGURED` |
| OpenAI Whisper STT (server-side transcription) | No | `OPENAI_API_KEY` | Returns `503 INTEGRATION_NOT_CONFIGURED` (browser Web Speech remains usable) |
| OpenAI TTS (neural MP3 speech synthesis) | No | `OPENAI_API_KEY` | Returns `503 INTEGRATION_NOT_CONFIGURED` (browser synthesis remains usable) |
| Azure Phoneme-Level Pronunciation Assessment | No | `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Returns `available: false`, `pronunciationScore: null`, `PROVIDER_NOT_CONFIGURED` |
| Google OAuth 2.0 Sign-In | No | `GOOGLE_CLIENT_ID` (+ `VITE_GOOGLE_CLIENT_ID`) | Returns `503 INTEGRATION_NOT_CONFIGURED` |
| Stripe / Razorpay Checkout & Webhooks | No | `PAYMENT_PROVIDER` + provider keys/secrets | Returns `503 INTEGRATION_NOT_CONFIGURED` (never fakes success) |
| S3 Object Storage | No | `STORAGE_PROVIDER=s3` + `S3_*` + SDK wiring | Returns `503 INTEGRATION_NOT_CONFIGURED` (wire `@aws-sdk/client-s3` in `storage.provider.ts`) |
| SMTP Transactional Email | No | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Optional; email status reported as unconfigured |

---

## Local Quickstart

### Prerequisites
- **Node.js** 20+ (22 recommended) and **npm** 10+
- **Docker** & **Docker Compose** (for local PostgreSQL 16)

### 1. Configure Environment Variables

```bash
cp .env.example .env
cp .env.example apps/api/.env
```

Replace `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` with strong random values (e.g., `openssl rand -base64 48`). Leave third-party AI/OAuth/payment keys blank to run in zero-key local mode.

### 2. Install Dependencies

```bash
npm install
```

### 3. Start PostgreSQL, Generate Client, Migrate & Seed

```bash
npm run db:up        # Starts postgres:16-alpine (cadence-postgres) on port 5432
npm run db:generate  # Runs prisma generate
npm run db:migrate   # Runs prisma migrate dev
npm run db:seed      # Seeds admin, demo learner, 2 courses, 11 lessons, 18 words, 13 roleplays, 12 achievements
```

### 4. Start Development Servers

Run in two terminals:

```bash
# Terminal 1 — API server (http://localhost:4000)
npm run dev:api

# Terminal 2 — Web app (http://localhost:5173, proxies /api -> localhost:4000)
npm run dev:web
```

### Root npm Scripts

| Script | Description |
| --- | --- |
| `npm run dev:api` | Watch-mode Express API (`tsx watch src/index.ts`) |
| `npm run dev:web` | Vite dev server on port `5173` |
| `npm run build` | Build `@cadence/api` (`tsc`) and `@cadence/web` (`tsc --noEmit && vite build`) |
| `npm run typecheck` | Typecheck both workspaces without emitting |
| `npm run test` | Run Vitest suites in both `@cadence/api` and `@cadence/web` |
| `npm run db:up` / `npm run db:down` | Start or stop the Docker Compose PostgreSQL service |
| `npm run db:generate` | Regenerate Prisma Client |
| `npm run db:migrate` | Apply development migrations (`prisma migrate dev`) |
| `npm run db:deploy` | Apply committed migrations in production (`prisma migrate deploy`) |
| `npm run db:seed` | Run idempotent seed script (`apps/api/prisma/seed.ts`) |

---

## Seeded Local Development Credentials

Defined via `SEED_*` variables in `.env.example` and upserted by `apps/api/prisma/seed.ts`:

| Role | Default Email | Default Password | Env Override |
| --- | --- | --- | --- |
| `ADMIN` | `admin@cadence.local` | `AdminChangeMe123!` | `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` |
| `USER` | `learner@cadence.local` | `LearnerPass123!` | `SEED_DEMO_EMAIL` / `SEED_DEMO_PASSWORD` |

> **Security Warning:** These credentials are strictly for **local development and QA**. Rotate the admin password and disable or override seed defaults before any staging or production deployment (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
