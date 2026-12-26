# Cadence REST API Reference (`/api/v1/*`)

> **Implementation Note:** At the time this documentation suite was generated, `apps/api/src/routes/helpers.ts`, middleware, providers, services, and `schema.prisma` are in place while feature router files are being wired. Endpoints below represent the canonical `/api/v1/*` contract derived directly from the platform specification, `schema.prisma`, `routes/helpers.ts`, and provider adapters. Verify exact route mounts in `apps/api/src/index.ts` as routers are finalized.

---

## Base URL & Conventions

- **Development Base URL:** `http://localhost:4000/api/v1` (proxied from `http://localhost:5173/api` by Vite)
- **Content Type:** `application/json` (except multipart audio uploads and raw-body Stripe webhooks)
- **Authentication:** `Authorization: Bearer <accessToken>` on all protected routes
- **Role Protection:** Admin routes require `role: "ADMIN"` via `requireRole('ADMIN')`

### Standard Error Envelope

Returned consistently by `apps/api/src/middleware/errorHandler.ts`:

```json
{
  "error": {
    "code": "INTEGRATION_NOT_CONFIGURED",
    "message": "OpenAI API key is not configured...",
    "details": {
      "provider": "OpenAI AI Tutor",
      "requiredEnv": "OPENAI_API_KEY",
      "setupGuide": "docs/AI_INTEGRATION_SETUP.md"
    }
  }
}
```

### Common HTTP Error Codes

| HTTP Status | `error.code` | Cause |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Zod validation failed (`details` has field errors) |
| `400` | `AUDIO_REQUIRED` | Missing WAV audio buffer for phonetic assessment |
| `401` | `UNAUTHORIZED` / `INVALID_TOKEN` / `ACCOUNT_INACTIVE` | Missing, expired, invalid token, or deactivated user |
| `401` | `INVALID_GOOGLE_TOKEN` / `GOOGLE_AUD_MISMATCH` / `GOOGLE_EMAIL_UNVERIFIED` | Google ID token verification failure |
| `402` | `PLAN_LIMIT_REACHED` | Daily `FREE` quota reached (`10` AI messages or `5` voice min/day) |
| `403` | `FORBIDDEN` | Authenticated user lacks required `UserRole` |
| `404` | `NOT_FOUND` | Record not found (or Prisma `P2025`) |
| `409` | `CONFLICT` | Unique constraint violation (e.g., duplicate email; Prisma `P2002`) |
| `429` | `RATE_LIMITED` | Sliding-window limit exceeded (`details.retryAfterSec`) |
| `502` | `AI_PROVIDER_ERROR` / `STT_PROVIDER_ERROR` / `TTS_PROVIDER_ERROR` / `PRONUNCIATION_PROVIDER_ERROR` / `RAZORPAY_ERROR` | Upstream provider returned non-2xx |
| `503` | `INTEGRATION_NOT_CONFIGURED` | Optional external API key/provider not configured server-side |
| `500` | `INTERNAL_ERROR` | Unexpected server error (logged to `SystemErrorLog`) |

---

## Health & System Status

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Liveness & DB readiness check plus non-secret `getIntegrationStatus()` flags |

---

## 1. Auth (`/api/v1/auth`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Create `User`, `UserProfile`, and `FREE` `Subscription`; returns sanitized user + `{ accessToken, refreshToken }` |
| `POST` | `/auth/login` | Public | Verify email/password (`scrypt`), update `lastLoginAt`, issue access + refresh tokens |
| `POST` | `/auth/google` | Public | Verify Google `idToken` via `verifyGoogleIdToken`; upsert `User` (`authProvider: GOOGLE`); returns `503` if `GOOGLE_CLIENT_ID` unset |
| `POST` | `/auth/refresh` | Public | Rotate refresh token (revokes old `RefreshToken.tokenHash`, issues new pair) |
| `POST` | `/auth/logout` | Bearer | Revoke current refresh token (`revokedAt`) |
| `GET` | `/auth/me` | Bearer | Returns `getFullUser()` (`profile`, `goals`, `subscription` with `limits`, `integrations`) |
| `POST` | `/auth/password/forgot` | Public | Create hashed `PasswordResetToken` (TTL `PASSWORD_RESET_TTL_MINUTES`); sends via SMTP if configured |
| `POST` | `/auth/password/reset` | Public | Validate token hash, expiry, and `usedAt`; update `passwordHash` and revoke active refresh tokens |

---

## 2. Onboarding (`/api/v1/onboarding`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/onboarding/state` | Bearer | Retrieve current `onboardingStep`, `onboardingCompleted`, profile fields, goals, and latest initial `LearningAssessment` |
| `PATCH` | `/onboarding/step` | Bearer | Persist incremental 11-step onboarding fields (`nativeLanguage`, `timezone`, `preferredAccent`, `dailyTargetMinutes`, `difficulties`, `careerGoal`, `personalGoal`, `reminderEnabled`, `reminderTime`, `micPermissionGranted`, `onboardingStep`) |
| `PUT` | `/onboarding/goals` | Bearer | Upsert ordered `LearningGoal[]` (`code`, `label`, `priority`, `targetDate`) |
| `POST` | `/onboarding/assessment` | Bearer | Run deterministic initial assessment (`LearningAssessment`) on optional speaking transcript; `pronunciationScore` is `null` unless Azure is configured |
| `POST` | `/onboarding/complete` | Bearer | Mark `onboardingCompleted = true` and trigger `generatePersonalizedLearningPlan(userId)` |

---

## 3. Dashboard (`/api/v1/dashboard`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/dashboard` | Bearer | Aggregated overview: profile XP/streak, today's `DailyStreak` progress, active `LearningPlan`, due `SavedWord` count, recent `SpeakingSession`s, open `GrammarMistake` count, unread notifications, subscription usage/limits, and `integrations` |

---

## 4. Tutor, Voice Call, STT & TTS (`/api/v1/tutor`)

All live OpenAI operations log to `AIUsageLog`, enforce `PLAN_PRICING` daily limits (`402 PLAN_LIMIT_REACHED`), and return `503 INTEGRATION_NOT_CONFIGURED` if `OPENAI_API_KEY` is blank.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/tutor/conversations` | Bearer | List user's `Conversation` history (filterable by `mode`: `TEXT`, `VOICE_CALL`, `ROLEPLAY`, `IELTS`, `ONBOARDING`) |
| `POST` | `/tutor/conversations` | Bearer | Start a new conversation (`title`, `topic`, `mode`, `difficulty`, optional `roleplayScenarioId`) |
| `GET` | `/tutor/conversations/:id` | Bearer | Fetch conversation details and ordered `ConversationMessage[]` |
| `POST` | `/tutor/conversations/:id/messages` | Bearer | Send user turn, persist message, invoke `AIProvider.complete`, persist assistant reply + inline gentle tip (`transcriptMeta`), increment `dailyAiMessagesUsed` |
| `POST` | `/tutor/conversations/:id/end` | Bearer | Close conversation (`endedAt`, `durationSeconds`), optionally generate AI summary & feedback (`feedbackJson`), award XP/streak |
| `POST` | `/tutor/stt` | Bearer | `multipart/form-data` (`audio` file, optional `language`) → `sttProvider.transcribe` (OpenAI Whisper `whisper-1`) |
| `POST` | `/tutor/tts` | Bearer | JSON `{ text, voice?, speed? }` → `ttsProvider.synthesize` returning `audio/mpeg` MP3 stream (`gpt-4o-mini-tts`) |

---

## 5. Speaking, Mistakes & Pronunciation (`/api/v1/speaking`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/speaking/sessions` | Bearer | List `SpeakingSession` records with attached `SpeechAssessment` |
| `POST` | `/speaking/sessions` | Bearer | Submit transcript (and optional consented `audio` upload saved via `savePermittedAudio`), run `assessment.service` deterministic analysis, persist `SpeechAssessment` + extracted `GrammarMistake[]`, award XP/streak |
| `GET` | `/speaking/sessions/:id` | Bearer | Full speaking report (`grammarScore`, `vocabularyScore`, `pronunciationScore`, `pronunciationStatus`, `fluencyScore`, `speechPaceWpm`, `fillerWordsJson`, `hesitationCount`, `clarityScore`, `overallScore`, `estimatedCefr`, `strengths`, `improvements`) |
| `GET` | `/speaking/mistakes` | Bearer | List `GrammarMistake[]` (filter by `category`, `savedForRevision`, `isMastered`) |
| `PATCH` | `/speaking/mistakes/:id` | Bearer | Toggle `savedForRevision`, mark `isMastered`, or increment `practiceCount` |
| `GET` | `/speaking/pronunciation` | Bearer | List user's `PronunciationAttempt[]` (filter by `isDifficult`) |
| `POST` | `/speaking/pronunciation/assess` | Bearer | Submit `targetText`, optional `recognizedText`, and optional WAV audio buffer. Calls Azure Speech when configured; otherwise saves honest transcript-level note with `phoneticAvailable: false` and `accuracyScore: null` (or text similarity only) |
| `PATCH` | `/speaking/pronunciation/:id` | Bearer | Toggle `isDifficult` bookmark |

---

## 6. Learn: Courses, Grammar, Vocab & Roadmap (`/api/v1/learn`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/learn/courses` | Bearer | List `PUBLISHED` `Course[]` with lesson counts and user completion summary |
| `GET` | `/learn/courses/:slug` | Bearer | Course detail with ordered `Lesson[]` and user's `LessonProgress` |
| `GET` | `/learn/lessons/:slug` | Bearer | Lesson explanation, `examples`, `exercises` JSON, and user's progress |
| `POST` | `/learn/lessons/:id/submit` | Bearer | Grade exercises, upsert `LessonProgress` (`score`, `bestScore`, `attempts`, `COMPLETED`), award `xpReward` and evaluate achievements |
| `GET` | `/learn/grammar` | Bearer | List grammar lessons filterable by `GrammarCategory` (`TENSES`, `ARTICLES`, `PREPOSITIONS`, `MODALS`, etc.) and `Difficulty` |
| `GET` | `/learn/vocabulary` | Bearer | Browse `PUBLISHED` `VocabularyWord[]` (filter by `difficulty`, `category`, search query) + today's daily word |
| `GET` | `/learn/vocabulary/saved` | Bearer | List user's `SavedWord[]` including SM-2 due-for-review filter (`dueOnly=true`) |
| `POST` | `/learn/vocabulary/:id/save` | Bearer | Add word to user's `SavedWord` deck |
| `POST` | `/learn/vocabulary/:id/review` | Bearer | Record SM-2 review quality (`0`–`5`), update `masteryLevel`, `easeFactor`, `intervalDays`, `nextReviewAt`, `lastReviewedAt`, and award XP |
| `DELETE` | `/learn/vocabulary/:id/save` | Bearer | Remove word from saved deck |
| `GET` | `/learn/roadmap` | Bearer | Get active `LearningPlan` (`weeklyTasks`, `monthlyGoals`, `focusAreas`) |
| `POST` | `/learn/roadmap/regenerate` | Bearer | Regenerate active `LearningPlan` from latest profile, goals, and top `GrammarMistake` categories |

---

## 7. Practice: Roleplays & IELTS (`/api/v1/practice`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/practice/roleplays` | Bearer | List `PUBLISHED` `RoleplayScenario[]` (filter by `category`, `difficulty`) with `isPremium` flag |
| `GET` | `/practice/roleplays/:slug` | Bearer | Scenario details (`userRole`, `aiRole`, `openingPrompt`, `keyObjectives`, `usefulPhrases`) |
| `POST` | `/practice/roleplays/:slug/start` | Bearer | Enforce `isEffectivePremium` for `isPremium` scenarios; create `Conversation` (`mode: ROLEPLAY`) seeded with `openingPrompt` |
| `GET` | `/practice/ielts/prompts` | Bearer | List practice cue cards / prompts for `PART_1`, `PART_2`, `PART_3`, `FULL_MOCK` |
| `GET` | `/practice/ielts/attempts` | Bearer | List user's `IELTSAttempt[]` history |
| `POST` | `/practice/ielts/attempts` | Bearer | Submit `part`, `cueCardTitle`, `cueCardPrompts`, `transcript`, `durationSeconds`. Computes practice band estimates (`aiEvaluated: true` if OpenAI configured, deterministic estimate otherwise); `pronunciationBand` is `null` without Azure |

---

## 8. Progress & Notifications (`/api/v1/progress`, `/api/v1/notifications`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/progress/overview` | Bearer | Time-series `DailyStreak[]`, `XPTransaction[]` ledger, speaking score trends, and mistake category breakdown |
| `GET` | `/progress/achievements` | Bearer | All `Achievement` definitions with unlocked state and `unlockedAt` from `UserAchievement` |
| `GET` | `/notifications` | Bearer | List user's `Notification[]` (`REMINDER`, `STREAK`, `ACHIEVEMENT`, `BILLING`, `SYSTEM`) |
| `PATCH` | `/notifications/:id/read` | Bearer | Mark single notification read (`readAt`) |
| `POST` | `/notifications/read-all` | Bearer | Mark all unread notifications read |

---

## 9. Billing & Webhooks (`/api/v1/billing`)

> **Never Hardcoded:** Checkout always calls Stripe or Razorpay server-side (`apps/api/src/providers/payment.provider.ts`). Without keys, returns `503 INTEGRATION_NOT_CONFIGURED`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/billing/plans` | Public | Returns `PLAN_PRICING` (`FREE` vs `PREMIUM`, limits, USD/INR amounts) and active `PAYMENT_PROVIDER` status |
| `GET` | `/billing/subscription` | Bearer | Current `Subscription`, daily usage counters, and `Payment[]` history |
| `POST` | `/billing/checkout` | Bearer | Body `{ interval: "MONTHLY" \| "ANNUAL" }` → creates Stripe Checkout Session or Razorpay Subscription and returns `{ provider, checkoutUrl, externalSessionId, amountCents, currency }` |
| `POST` | `/billing/cancel` | Bearer | Sets `cancelAtPeriodEnd: true` on active external subscription |
| `POST` | `/billing/webhooks/stripe` | Signature (`stripe-signature`) | Raw body verified with `verifyStripeWebhook`; idempotently updates `Subscription` & `Payment` via unique `externalSubscriptionId` / `externalPaymentId` |
| `POST` | `/billing/webhooks/razorpay` | Signature (`x-razorpay-signature`) | Raw body verified with `verifyRazorpayWebhook` (HMAC-SHA256 + `timingSafeEqual`); updates `Subscription` & `Payment` |

---

## 10. Admin Operations (`/api/v1/admin`)

All routes require `requireAuth` **and** `requireRole('ADMIN')`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/admin/overview` | `ADMIN` | Platform KPIs: total/active users, sessions, active Premium subscriptions, revenue summary, AI calls & error rates |
| `GET` | `/admin/users` | `ADMIN` | Paginated user list with search, role, active status, and subscription tier |
| `PATCH` | `/admin/users/:id` | `ADMIN` | Update `role` or `isActive` (deactivation immediately invalidates API access) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/admin/courses`, `/admin/lessons` | `ADMIN` | CRUD management for `Course` and `Lesson` (`DRAFT`, `PUBLISHED`, `ARCHIVED`) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/admin/vocabulary` | `ADMIN` | CRUD management for `VocabularyWord` and daily word assignment (`isDailyWord`, `dailyDate`) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/admin/roleplays` | `ADMIN` | CRUD management for `RoleplayScenario` (`isPremium`, `status`, prompts) |
| `GET` | `/admin/subscriptions` | `ADMIN` | Inspect `Subscription[]` and `Payment[]` ledger |
| `GET` | `/admin/ai-usage` | `ADMIN` | Query `AIUsageLog[]` aggregated by `provider`, `operation`, `model`, latency, tokens, and failure codes |
| `GET` | `/admin/errors` | `ADMIN` | Query `SystemErrorLog[]` filtered by `severity` (`WARN`, `ERROR`, `CRITICAL`) and `source` |
