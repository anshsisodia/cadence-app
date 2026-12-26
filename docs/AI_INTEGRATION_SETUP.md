# External AI, Speech, Auth, Storage & Payment Setup Guide

Every external integration in Cadence is **optional and server-side only**. Add credentials to `apps/api/.env` (never `apps/web/.env`, except the public `VITE_GOOGLE_CLIENT_ID`). Restart the API server after updating environment variables, and verify live status in `GET /api/v1/health` or `GET /api/v1/auth/me` (`integrations`).

> **Never commit `.env` or secret keys to Git.**

---

## 1. OpenAI (AI Tutor, Roleplay, IELTS Examiner, Whisper STT & TTS)

A single `OPENAI_API_KEY` unlocks three adapters simultaneously:
- `apps/api/src/providers/ai.provider.ts` (`openaiChat`)
- `apps/api/src/providers/stt.provider.ts` (`openaiStt` — Whisper)
- `apps/api/src/providers/tts.provider.ts` (`openaiTts` — Neural MP3 synthesis)

### Steps
1. Sign in to the [OpenAI Platform](https://platform.openai.com/) and create an API key under **API keys**.
2. Set a usage budget/alert under **Billing → Usage limits**.
3. Add the variables to `apps/api/.env`:

```env
OPENAI_API_KEY=sk-proj-...
OPENAI_CHAT_MODEL=gpt-4o-mini
OPENAI_STT_MODEL=whisper-1
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=alloy
```

### Verification
- Restart `@cadence/api`.
- Confirm `integrations.openaiChat.configured`, `openaiStt.configured`, and `openaiTts.configured` are `true`.
- Send a tutor message; check that latency and `tokensUsed` appear in `AIUsageLog`.
- Test **Whisper STT** by uploading a short `.webm`/`.wav` recording (`POST /api/v1/tutor/stt`).
- Test **TTS** by synthesizing a short phrase (`POST /api/v1/tutor/tts`) and verifying `Content-Type: audio/mpeg`.

---

## 2. Azure Cognitive Services Speech (Phoneme-Level Pronunciation)

Cadence's `apps/api/src/providers/pronunciation.provider.ts` calls Azure's Pronunciation Assessment REST API with `Granularity: "Phoneme"` and `Dimension: "Comprehensive"`. Without it, Cadence **explicitly returns `available: false` and `pronunciationScore: null`**.

### Steps
1. In the [Azure Portal](https://portal.azure.com/), create a **Speech** resource (Azure AI Services → Speech).
2. Choose a region close to your users (e.g., `centralindia`, `eastus`, `westeurope`).
3. Under **Keys and Endpoint**, copy **Key 1** and **Location/Region**.
4. Add to `apps/api/.env`:

```env
AZURE_SPEECH_KEY=your-azure-speech-key
AZURE_SPEECH_REGION=centralindia
```

### Important Audio Format Note
The adapter posts raw audio to:
`https://<AZURE_SPEECH_REGION>.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US`
with default `Content-Type: audio/wav; codecs=audio/pcm; samplerate=16000`. Clients should send 16 kHz mono PCM WAV buffers (or pass the matching `contentType`).

### Verification
- Confirm `integrations.azurePronunciation.configured === true`.
- Submit a pronunciation recording and verify non-null `accuracyScore`, `fluencyScore`, `completenessScore`, `pronunciationScore`, and per-word `wordScores`.
- Verify a row with `provider: "azure"`, `operation: "pronunciation"` appears in `AIUsageLog`.

---

## 3. Google OAuth 2.0 Sign-In

`apps/api/src/providers/google-auth.provider.ts` verifies Google ID tokens against `https://oauth2.googleapis.com/tokeninfo`, validating `aud === GOOGLE_CLIENT_ID` and `email_verified === "true"`.

### Steps
1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen**.
   - Configure app name, support email, and scopes (`openid`, `email`, `profile`).
2. Go to **Credentials → Create Credentials → OAuth client ID** → **Web application**.
3. Configure:
   - **Authorized JavaScript origins:**
     - Local: `http://localhost:5173`
     - Production: `https://your-domain.com`
   - **Authorized redirect URIs** (if using redirect flow): match your web app origin/callback.
4. Copy the **Client ID** (it is safe for the frontend; do **not** put any Client Secret in `apps/web`).
5. Set variables:

```env
# apps/api/.env
GOOGLE_CLIENT_ID=1234567890-abcdef.apps.googleusercontent.com

# apps/web/.env (public client ID only)
VITE_GOOGLE_CLIENT_ID=1234567890-abcdef.apps.googleusercontent.com
```

### Verification
- Confirm `integrations.googleAuth.configured === true`.
- Sign in using Google; confirm a `User` row is created with `authProvider: "GOOGLE"` and `googleSub` populated.

---

## 4. Payments & Subscriptions (Stripe or Razorpay)

Managed by `apps/api/src/providers/payment.provider.ts`. Set **one** active provider via `PAYMENT_PROVIDER`.

### Option A: Stripe (Global / USD)
1. In the [Stripe Dashboard](https://dashboard.stripe.com/), create a **Product** (`Cadence Premium`) with two recurring prices:
   - Monthly (`$12.00 USD`, matching `PLAN_PRICING.PREMIUM.monthlyUsdCents = 1200`)
   - Annual (`$96.00 USD`, matching `PLAN_PRICING.PREMIUM.annualUsdCents = 9600`)
2. Copy the Secret Key (`sk_test_...` or `sk_live_...`) and Price IDs (`price_...`).
3. Configure a webhook endpoint pointing to:
   - `https://api.your-domain.com/api/v1/billing/webhooks/stripe`
   - Recommended events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`.
4. Copy the Webhook Signing Secret (`whsec_...`).
5. Add to `apps/api/.env`:

```env
PAYMENT_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_MONTHLY_USD=price_...
STRIPE_PRICE_ANNUAL_USD=price_...
```

6. For **local webhook testing**, forward events with the Stripe CLI:
   ```bash
   stripe listen --forward-to http://localhost:4000/api/v1/billing/webhooks/stripe
   ```
   Use the temporary `whsec_...` printed by the CLI in `apps/api/.env`.

### Option B: Razorpay (India / INR)
1. In the [Razorpay Dashboard](https://dashboard.razorpay.com/), switch to **Test Mode** first.
2. Create two Subscription **Plans**:
   - Monthly (`₹499 INR`, matching `monthlyInrPaise = 49900`)
   - Annual (`₹3,999 INR`, matching `annualInrPaise = 399900`)
3. Generate API keys under **Settings → API Keys**.
4. Configure a webhook pointing to `https://api.your-domain.com/api/v1/billing/webhooks/razorpay` (subscription & payment events) and set a webhook secret.
5. Add to `apps/api/.env`:

```env
PAYMENT_PROVIDER=razorpay
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RAZORPAY_PLAN_MONTHLY_INR=plan_...
RAZORPAY_PLAN_ANNUAL_INR=plan_...
```

### Verification
- Confirm `integrations.payments.configured === true` and `provider` matches `"stripe"` or `"razorpay"`.
- Trigger a test checkout (`POST /api/v1/billing/checkout`) and verify webhook signature checks reject tampered payloads while upgrading valid test subscriptions in `Subscription` + `Payment`.

---

## 5. Object Storage (Local Disk vs S3-Compatible)

Managed by `apps/api/src/providers/storage.provider.ts` (`savePermittedAudio`) for **consented user audio recordings** only.

### Default: Local Filesystem
```env
STORAGE_PROVIDER=local
LOCAL_STORAGE_DIR=./uploads
```
Audio files are written to `./uploads/audio/<userId>/<timestamp>-<uuid>.<ext>`.

### Production: S3-Compatible Storage (AWS S3, Cloudflare R2, MinIO)
1. Create a **private** bucket (no public read access; serve audio via short-lived signed URLs if playback is exposed).
2. Create scoped IAM credentials with `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject` limited to `arn:aws:s3:::<bucket>/audio/*`.
3. Configure `apps/api/.env`:

```env
STORAGE_PROVIDER=s3
S3_BUCKET=cadence-audio-prod
S3_REGION=ap-south-1
S3_ENDPOINT=                 # Optional for R2/MinIO/Spaces
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

> **Implementation Note:** In the current `apps/api/src/providers/storage.provider.ts`, setting `STORAGE_PROVIDER=s3` validates credentials and then intentionally throws `503 INTEGRATION_NOT_CONFIGURED` reminding you to install `@aws-sdk/client-s3` and wire the `PutObjectCommand` inside `savePermittedAudio()`. Complete that adapter edit before switching production traffic to S3.

---

## 6. Transactional Email (Optional SMTP)

Used for password reset links and optional reminders:

```env
SMTP_HOST=smtp.resend.com
SMTP_PORT=587
SMTP_USER=resend
SMTP_PASS=re_...
EMAIL_FROM="Cadence <noreply@your-domain.com>"
```
