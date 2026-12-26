import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:4000'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),

  FREE_ACCESS_MODE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  OPENAI_CHAT_MODEL: z.string().default('gpt-4o-mini'),
  OPENAI_STT_MODEL: z.string().default('whisper-1'),
  OPENAI_TTS_MODEL: z.string().default('gpt-4o-mini-tts'),
  OPENAI_TTS_VOICE: z.string().default('alloy'),

  AZURE_SPEECH_KEY: z.string().optional().default(''),
  AZURE_SPEECH_REGION: z.string().optional().default(''),

  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./uploads'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default(''),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),

  PAYMENT_PROVIDER: z.enum(['none', 'stripe', 'razorpay']).default('none'),
  STRIPE_SECRET_KEY: z.string().optional().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),
  STRIPE_PRICE_MONTHLY_USD: z.string().optional().default(''),
  STRIPE_PRICE_ANNUAL_USD: z.string().optional().default(''),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  RAZORPAY_PLAN_MONTHLY_INR: z.string().optional().default(''),
  RAZORPAY_PLAN_ANNUAL_INR: z.string().optional().default(''),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('Cadence <noreply@cadence.example>'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export interface IntegrationStatus {
  freeAccessMode: boolean;
  openaiChat: { configured: boolean; model: string; baseUrl: string; envVar: string };
  openaiStt: { configured: boolean; model: string; envVar: string };
  openaiTts: { configured: boolean; model: string; envVar: string };
  azurePronunciation: { configured: boolean; envVar: string; note: string };
  googleAuth: { configured: boolean; envVar: string };
  payments: {
    configured: boolean;
    provider: 'none' | 'stripe' | 'razorpay';
    envVar: string;
  };
  storage: {
    provider: 'local' | 's3';
    configured: boolean;
  };
  email: {
    configured: boolean;
    envVar: string;
  };
}

export function getIntegrationStatus(): IntegrationStatus {
  const hasOpenAI = Boolean(env.OPENAI_API_KEY.trim());
  const hasAzure = Boolean(env.AZURE_SPEECH_KEY.trim() && env.AZURE_SPEECH_REGION.trim());
  const hasStripe = Boolean(env.STRIPE_SECRET_KEY.trim() && env.STRIPE_PRICE_MONTHLY_USD.trim());
  const hasRazorpay = Boolean(env.RAZORPAY_KEY_ID.trim() && env.RAZORPAY_KEY_SECRET.trim());
  const paymentConfigured =
    (env.PAYMENT_PROVIDER === 'stripe' && hasStripe) ||
    (env.PAYMENT_PROVIDER === 'razorpay' && hasRazorpay);

  return {
    freeAccessMode: env.FREE_ACCESS_MODE,
    openaiChat: {
      configured: hasOpenAI,
      model: env.OPENAI_CHAT_MODEL,
      baseUrl: env.OPENAI_BASE_URL,
      envVar: 'OPENAI_API_KEY (works with Gemini/Groq/OpenRouter free tiers via OPENAI_BASE_URL)',
    },
    openaiStt: { configured: hasOpenAI, model: env.OPENAI_STT_MODEL, envVar: 'OPENAI_API_KEY' },
    openaiTts: { configured: hasOpenAI, model: env.OPENAI_TTS_MODEL, envVar: 'OPENAI_API_KEY' },
    azurePronunciation: {
      configured: hasAzure,
      envVar: 'AZURE_SPEECH_KEY + AZURE_SPEECH_REGION',
      note: hasAzure
        ? 'Phonetic pronunciation scoring is active.'
        : 'True phoneme-level pronunciation scoring requires Azure Speech. Only transcript-based feedback is available until configured.',
    },
    googleAuth: { configured: Boolean(env.GOOGLE_CLIENT_ID.trim()), envVar: 'GOOGLE_CLIENT_ID' },
    payments: {
      configured: paymentConfigured,
      provider: paymentConfigured ? env.PAYMENT_PROVIDER : 'none',
      envVar: 'PAYMENT_PROVIDER + STRIPE_SECRET_KEY (or RAZORPAY_KEY_ID/SECRET)',
    },
    storage: {
      provider: env.STORAGE_PROVIDER,
      configured:
        env.STORAGE_PROVIDER === 'local' ||
        Boolean(env.S3_BUCKET.trim() && env.S3_ACCESS_KEY_ID.trim() && env.S3_SECRET_ACCESS_KEY.trim()),
    },
    email: {
      configured: Boolean(env.SMTP_HOST.trim() && env.SMTP_USER.trim()),
      envVar: 'SMTP_HOST + SMTP_USER + SMTP_PASS',
    },
  };
}
