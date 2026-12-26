import { createHmac, timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';
import type { BillingInterval, PaymentProvider } from '@prisma/client';
import { env } from '../config/env.js';
import { AppError, IntegrationNotConfiguredError } from '../lib/errors.js';

export interface CheckoutSessionResult {
  provider: PaymentProvider;
  checkoutUrl: string;
  externalSessionId: string;
  amountCents: number;
  currency: string;
}

export const PLAN_PRICING = {
  FREE: {
    name: 'Free',
    dailyAiMessages: 10,
    dailyVoiceMinutes: 5,
    monthlyUsdCents: 0,
    annualUsdCents: 0,
    monthlyInrPaise: 0,
    annualInrPaise: 0,
  },
  PREMIUM: {
    name: 'Premium',
    dailyAiMessages: 1000,
    dailyVoiceMinutes: 180,
    monthlyUsdCents: 1200,
    annualUsdCents: 9600,
    monthlyInrPaise: 49900,
    annualInrPaise: 399900,
  },
} as const;

export function isPaymentConfigured(): boolean {
  if (env.PAYMENT_PROVIDER === 'stripe') {
    return Boolean(env.STRIPE_SECRET_KEY.trim() && env.STRIPE_PRICE_MONTHLY_USD.trim());
  }
  if (env.PAYMENT_PROVIDER === 'razorpay') {
    return Boolean(env.RAZORPAY_KEY_ID.trim() && env.RAZORPAY_KEY_SECRET.trim());
  }
  return false;
}

export async function createSubscriptionCheckout(params: {
  userId: string;
  email: string;
  interval: BillingInterval;
}): Promise<CheckoutSessionResult> {
  if (env.PAYMENT_PROVIDER === 'stripe' && env.STRIPE_SECRET_KEY.trim()) {
    const priceId =
      params.interval === 'ANNUAL' ? env.STRIPE_PRICE_ANNUAL_USD : env.STRIPE_PRICE_MONTHLY_USD;
    if (!priceId.trim()) {
      throw new IntegrationNotConfiguredError(
        'Stripe Billing',
        params.interval === 'ANNUAL' ? 'STRIPE_PRICE_ANNUAL_USD' : 'STRIPE_PRICE_MONTHLY_USD',
      );
    }

    const stripe = new Stripe(env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: params.email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: {
        userId: params.userId,
        interval: params.interval,
        planTier: 'PREMIUM',
      },
      success_url: `${env.APP_URL}/profile?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_URL}/profile?billing=canceled`,
    });

    if (!session.url) {
      throw new AppError(502, 'CHECKOUT_URL_MISSING', 'Stripe did not return a checkout URL.');
    }

    return {
      provider: 'STRIPE',
      checkoutUrl: session.url,
      externalSessionId: session.id,
      amountCents:
        params.interval === 'ANNUAL'
          ? PLAN_PRICING.PREMIUM.annualUsdCents
          : PLAN_PRICING.PREMIUM.monthlyUsdCents,
      currency: 'USD',
    };
  }

  if (env.PAYMENT_PROVIDER === 'razorpay' && env.RAZORPAY_KEY_ID.trim() && env.RAZORPAY_KEY_SECRET.trim()) {
    const planId =
      params.interval === 'ANNUAL' ? env.RAZORPAY_PLAN_ANNUAL_INR : env.RAZORPAY_PLAN_MONTHLY_INR;
    if (!planId.trim()) {
      throw new IntegrationNotConfiguredError(
        'Razorpay Subscriptions',
        params.interval === 'ANNUAL' ? 'RAZORPAY_PLAN_ANNUAL_INR' : 'RAZORPAY_PLAN_MONTHLY_INR',
      );
    }

    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        plan_id: planId,
        total_count: params.interval === 'ANNUAL' ? 1 : 12,
        notes: { userId: params.userId, interval: params.interval },
      }),
    });

    if (!res.ok) {
      throw new AppError(502, 'RAZORPAY_ERROR', `Razorpay returned HTTP ${res.status}.`);
    }
    const sub = (await res.json()) as { id: string; short_url?: string };
    return {
      provider: 'RAZORPAY',
      checkoutUrl: sub.short_url ?? `${env.APP_URL}/profile?billing=pending`,
      externalSessionId: sub.id,
      amountCents:
        params.interval === 'ANNUAL'
          ? PLAN_PRICING.PREMIUM.annualInrPaise
          : PLAN_PRICING.PREMIUM.monthlyInrPaise,
      currency: 'INR',
    };
  }

  throw new IntegrationNotConfiguredError(
    'Subscription Payments',
    'PAYMENT_PROVIDER + STRIPE_SECRET_KEY (or RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET)',
    'Payments are not configured on this server. No payment success is ever hardcoded—configure Stripe or Razorpay in apps/api/.env for live verified checkout.',
  );
}

export function verifyStripeWebhook(rawBody: Buffer, signature: string): Stripe.Event {
  if (!env.STRIPE_SECRET_KEY.trim() || !env.STRIPE_WEBHOOK_SECRET.trim()) {
    throw new IntegrationNotConfiguredError('Stripe Webhook', 'STRIPE_WEBHOOK_SECRET');
  }
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  return stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
}

export function verifyRazorpayWebhook(rawBody: string, signature: string): boolean {
  if (!env.RAZORPAY_WEBHOOK_SECRET.trim()) {
    throw new IntegrationNotConfiguredError('Razorpay Webhook', 'RAZORPAY_WEBHOOK_SECRET');
  }
  const expected = createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
