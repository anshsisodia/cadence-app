# Cadence Testing & QA Guide

This guide covers automated verification commands and the full manual end-to-end QA checklist across all Cadence modules.

---

## 1. Automated Verification

Run from the repository root (`/home/antigravity/cadence`):

```bash
# Typecheck both @cadence/api and @cadence/web
npm run typecheck

# Run Vitest unit/integration suites in both workspaces
npm run test

# Production builds for API (tsc) and Web (tsc + vite build)
npm run build
```

Run workspace-specific suites when iterating:

```bash
npm --workspace @cadence/api run test
npm --workspace @cadence/api run typecheck
npm --workspace @cadence/web run test
npm --workspace @cadence/web run typecheck
```

### Pre-Flight Environment for API Tests
Ensure PostgreSQL is running if integration tests touch Prisma:

```bash
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
```

### Key Automated Assertions to Maintain
- Password hashing (`scrypt` salt uniqueness, `timingSafeEqual` verify) and JWT/refresh token type separation
- Deterministic `assessment.service.ts` scoring: filler counts, WPM pace bands, common mistake detection (`discuss about`, `revert back`, `myself <Name>`, `he don't`, `i am working here since`), and explicit `pronunciationScore: null` when Azure is absent
- Gamification (`awardXpAndStreak` timezone dates, streak continuation/reset, idempotent achievement unlocks)
- Unconfigured integrations return `503 INTEGRATION_NOT_CONFIGURED` (never mocked success)
- RBAC rejects `USER` role with `403 FORBIDDEN` on `/api/v1/admin/*`
- Webhook signature rejection for invalid Stripe/Razorpay signatures

---

## 2. Manual End-to-End QA Checklist

Seeded local accounts (when `.env` uses defaults):
- **Learner:** `learner@cadence.local` / `LearnerPass123!`
- **Admin:** `admin@cadence.local` / `AdminChangeMe123!`

### A. Authentication & Account Security
- [ ] Register a new user with valid email and password; verify duplicate email returns `409 CONFLICT`.
- [ ] Verify invalid password returns `401` and does not disclose whether the email exists.
- [ ] Verify access token expiration triggers silent refresh via refresh token rotation, and old refresh token is revoked.
- [ ] Logout revokes refresh token and clears client session state.
- [ ] Google Sign-In button shows honest unconfigured state (`503`) when `GOOGLE_CLIENT_ID` is blank; succeeds and links `googleSub` when configured.
- [ ] Password reset flow rejects expired or reused tokens.
- [ ] Rapid repeated auth requests trigger `429 RATE_LIMITED` with `retryAfterSec`.

### B. 11-Step Onboarding
- [ ] Walk through all 11 onboarding steps from a fresh account and refresh mid-way to confirm `onboardingStep` persists in `UserProfile`.
- [ ] Select native language, timezone, preferred accent, learning goals (`LearningGoal[]`), difficulties, daily target minutes, and reminder time.
- [ ] Submit initial speaking assessment; verify `pronunciationScore` is `null` (with honest disclosure) when Azure is unconfigured.
- [ ] Complete onboarding; confirm `onboardingCompleted === true` and an active personalized `LearningPlan` is generated on the dashboard.

### C. AI Tutor (Text Chat)
- [ ] Start a new `TEXT` conversation and send a message.
- [ ] **Unconfigured mode:** Verify clear `503 INTEGRATION_NOT_CONFIGURED` message referencing `OPENAI_API_KEY` (no fake AI reply).
- [ ] **Configured mode:** Verify contextual reply persists in `ConversationMessage`, `dailyAiMessagesUsed` increments, and `AIUsageLog` records `tokensUsed` & `latencyMs`.
- [ ] Verify `FREE` user hits `402 PLAN_LIMIT_REACHED` after `10` daily AI messages.
- [ ] End conversation and verify summary/history list updates.

### D. Voice Call Mode
- [ ] Confirm browser microphone permission prompt and graceful handling if denied.
- [ ] Verify browser Web Speech fallback works on Chrome/Edge when OpenAI STT/TTS keys are unset.
- [ ] **Configured mode:** Record voice → confirm `/tutor/stt` returns Whisper transcript and `/tutor/tts` returns playable `audio/mpeg`.
- [ ] Verify `dailyVoiceMinutesUsed` increments and respects `FREE` limit (`5` min/day).

### E. Speaking Assessment & Mistake Notebook
- [ ] Submit a transcript containing intentional errors (e.g., *"Actually, I am working here since two years and we will discuss about this, um, basically"*).
- [ ] Confirm deterministic report flags fillers (`um`, `actually`, `basically`), WPM pace, and detects mistakes (`TENSE`, `PREPOSITION`).
- [ ] Confirm `pronunciationStatus` shows `PROVIDER_NOT_CONFIGURED` and `pronunciationScore` is `null` without Azure.
- [ ] Verify extracted mistakes appear in the Mistake Notebook; toggle `savedForRevision`, practice count, and `isMastered`.

### F. Grammar Academy, Vocabulary & Pronunciation Lab
- [ ] Open `grammar-academy` (10 lessons) and `professional-communication` (1 lesson); submit lesson exercises and confirm `LessonProgress` updates to `COMPLETED` and awards XP.
- [ ] Browse the 18 seeded vocabulary words, save a word (`SavedWord`), review it with SM-2 ratings (`0`–`5`), and confirm `nextReviewAt` and `intervalDays` update.
- [ ] Regenerate the learning roadmap after logging mistakes; confirm `focusAreas` reflect top recurring mistake categories.
- [ ] Practice a word and sentence in Pronunciation Lab; verify honest phonetic availability note without Azure (or real word-level scores with Azure).

### G. Roleplays (13 Seeded Scenarios)
- [ ] Browse categories (Interview, Workplace, Public Speaking, Travel, Everyday, Academic).
- [ ] Start a free scenario (e.g., `job-interview`, `travel-airport`, `casual-conversation`); confirm `openingPrompt` initializes a `ROLEPLAY` conversation.
- [ ] Attempt a `isPremium: true` scenario (e.g., `executive-presentation`, `public-speaking`, `business-negotiation`, `college-admission`) as a `FREE` user; verify premium gate enforcement.

### H. IELTS Speaking Practice
- [ ] Submit attempts for `PART_1`, `PART_2` (cue card), `PART_3`, and `FULL_MOCK`.
- [ ] Confirm UI explicitly labels scores as **practice estimates, NOT official IELTS scores**.
- [ ] Confirm `pronunciationBand` is `null` when Azure Speech is unconfigured.
- [ ] Confirm attempt persists in `IELTSAttempt` history.

### I. Progress, Gamification & Notifications
- [ ] Complete a lesson/speaking session; verify `XPTransaction`, `DailyStreak` (in user timezone), and `UserProfile.totalXp` update.
- [ ] Confirm unlocking conditions trigger `UserAchievement` (`first-session`, `grammar-5`, `vocab-10`, etc.) without duplicate entries.
- [ ] Open Notifications, mark one read, and test **Mark all read**.

### J. Billing & Subscriptions
- [ ] View pricing plans (`FREE` vs `PREMIUM`, USD/INR limits).
- [ ] **Unconfigured mode:** Attempt checkout; confirm `503 INTEGRATION_NOT_CONFIGURED` and plan remains `FREE`.
- [ ] **Configured test mode (Stripe/Razorpay):** Complete test checkout, send webhook with invalid signature (expect rejection), send valid signed webhook (expect `PREMIUM` activation and `Payment` record), then test `cancelAtPeriodEnd`.

### K. Admin Operations Console
- [ ] Log in as `learner@cadence.local`; confirm direct request to `/api/v1/admin/overview` returns `403 FORBIDDEN`.
- [ ] Log in as `admin@cadence.local`; verify dashboard KPIs, user search/deactivation, CRUD for courses/lessons/vocab/roleplays, subscription ledger, `AIUsageLog` analytics, and `SystemErrorLog` viewer.
- [ ] Deactivate a test user and confirm their existing Bearer JWT immediately fails with `401 ACCOUNT_INACTIVE`.
