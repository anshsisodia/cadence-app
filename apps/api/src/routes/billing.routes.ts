import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { BillingInterval, PaymentProvider, PaymentStatus, PlanTier, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import {
  createSubscriptionCheckout,
  isPaymentConfigured,
  PLAN_PRICING,
  verifyRazorpayWebhook,
  verifyStripeWebhook,
} from '../providers/payment.provider.js';
import { env, getIntegrationStatus } from '../config/env.js';
import { asyncHandler, getOrCreateSubscription } from './helpers.js';

export const billingRouter = Router();

const CheckoutSchema = z.object({
  interval: z.nativeEnum(BillingInterval),
});

billingRouter.get('/billing/plans', (_req, res) => {
  const status = getIntegrationStatus();
  res.json({
    freeAccessMode: env.FREE_ACCESS_MODE,
    plans: [
      {
        tier: PlanTier.FREE,
        ...PLAN_PRICING.FREE,
        dailyAiMessages: env.FREE_ACCESS_MODE ? PLAN_PRICING.PREMIUM.dailyAiMessages : PLAN_PRICING.FREE.dailyAiMessages,
        dailyVoiceMinutes: env.FREE_ACCESS_MODE ? PLAN_PRICING.PREMIUM.dailyVoiceMinutes : PLAN_PRICING.FREE.dailyVoiceMinutes,
        features: env.FREE_ACCESS_MODE
          ? [
              '100% Free — All features unlocked',
              'All Grammar Academy lessons & quizzes',
              'All 13 Real-Life Roleplays & IELTS Prep',
              'Speech Assessment, Mistakes & 4-Week Roadmap',
              'No card or payment required',
            ]
          : [
              `${PLAN_PRICING.FREE.dailyAiMessages} AI tutor messages per day`,
              `${PLAN_PRICING.FREE.dailyVoiceMinutes} voice minutes per day`,
              'Full Grammar Academy core lessons',
              'Deterministic speaking & mistake analysis',
              'Vocabulary builder with SM-2 flashcards',
            ],
      },
      {
        tier: PlanTier.PREMIUM,
        ...PLAN_PRICING.PREMIUM,
        features: [
          `${PLAN_PRICING.PREMIUM.dailyAiMessages} AI tutor messages per day`,
          `${PLAN_PRICING.PREMIUM.dailyVoiceMinutes} voice minutes per day`,
          'All premium lessons & advanced roleplays',
          'Priority IELTS AI examiner evaluations',
          'Extended speaking analytics & coaching history',
        ],
      },
    ],
    paymentConfigured: isPaymentConfigured(),
    paymentProvider: status.payments.provider,
  });
});

billingRouter.get(
  '/billing/subscription',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await prisma.userProfile.findUnique({ where: { userId: req.user!.id } });
    const subscription = await getOrCreateSubscription(req.user!.id, profile?.timezone);
    const payments = await prisma.payment.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 15,
    });
    res.json({
      freeAccessMode: env.FREE_ACCESS_MODE,
      subscription: {
        ...subscription,
        limits: env.FREE_ACCESS_MODE ? PLAN_PRICING.PREMIUM : PLAN_PRICING[subscription.planTier],
      },
      payments,
      paymentConfigured: isPaymentConfigured(),
    });
  }),
);

billingRouter.post(
  '/billing/checkout',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (env.FREE_ACCESS_MODE) {
      throw new AppError(
        400,
        'FREE_ACCESS_MODE',
        'All Cadence features are currently 100% free — no payment or subscription is required.',
      );
    }

    const body = CheckoutSchema.parse(req.body);
    const userId = req.user!.id;

    // HONESTY: throws 503 INTEGRATION_NOT_CONFIGURED if Stripe/Razorpay is not configured.
    // Never marks any payment PAID or subscription ACTIVE here!
    const checkout = await createSubscriptionCheckout({
      userId,
      email: req.user!.email,
      interval: body.interval,
    });

    const subscription = await getOrCreateSubscription(userId);
    const payment = await prisma.payment.create({
      data: {
        userId,
        subscriptionId: subscription.id,
        provider: checkout.provider,
        externalPaymentId: checkout.externalSessionId,
        amountCents: checkout.amountCents,
        currency: checkout.currency,
        status: PaymentStatus.PENDING,
        planTier: PlanTier.PREMIUM,
        billingInterval: body.interval,
      },
    });

    res.status(201).json({
      checkoutUrl: checkout.checkoutUrl,
      sessionId: checkout.externalSessionId,
      provider: checkout.provider,
      payment,
    });
  }),
);

billingRouter.post(
  '/billing/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sub = await getOrCreateSubscription(req.user!.id);
    if (sub.planTier === PlanTier.FREE) {
      throw new AppError(400, 'NO_PAID_SUBSCRIPTION', 'You are currently on the Free plan.');
    }
    const updated = await prisma.subscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: true },
    });
    res.json({ subscription: updated });
  }),
);

/**
 * Raw-body Stripe webhook handler — mount BEFORE express.json() in index.ts.
 */
export async function stripeWebhookHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string') {
      throw new AppError(400, 'MISSING_SIGNATURE', 'Missing stripe-signature header.');
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    const event = verifyStripeWebhook(rawBody, signature);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as {
        id: string;
        customer?: string;
        subscription?: string;
        metadata?: { userId?: string; interval?: string };
      };
      const userId = session.metadata?.userId;
      const interval =
        session.metadata?.interval === 'ANNUAL' ? BillingInterval.ANNUAL : BillingInterval.MONTHLY;
      const periodEnd = new Date(
        Date.now() + (interval === BillingInterval.ANNUAL ? 365 : 30) * 24 * 60 * 60 * 1000,
      );

      await prisma.$transaction(async (tx) => {
        await tx.payment.updateMany({
          where: { externalPaymentId: session.id },
          data: { status: PaymentStatus.SUCCEEDED },
        });
        if (userId) {
          await tx.subscription.upsert({
            where: { userId },
            update: {
              planTier: PlanTier.PREMIUM,
              billingInterval: interval,
              status: SubscriptionStatus.ACTIVE,
              paymentProvider: PaymentProvider.STRIPE,
              externalCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
              externalSubscriptionId:
                typeof session.subscription === 'string' ? session.subscription : undefined,
              currentPeriodStart: new Date(),
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
            },
            create: {
              userId,
              planTier: PlanTier.PREMIUM,
              billingInterval: interval,
              status: SubscriptionStatus.ACTIVE,
              paymentProvider: PaymentProvider.STRIPE,
              externalCustomerId: typeof session.customer === 'string' ? session.customer : null,
              externalSubscriptionId:
                typeof session.subscription === 'string' ? session.subscription : null,
              currentPeriodStart: new Date(),
              currentPeriodEnd: periodEnd,
            },
          });
        }
      });
    } else if (event.type === 'customer.subscription.deleted') {
      const subObj = event.data.object as { id: string };
      await prisma.subscription.updateMany({
        where: { externalSubscriptionId: subObj.id },
        data: {
          planTier: PlanTier.FREE,
          status: SubscriptionStatus.CANCELED,
          cancelAtPeriodEnd: false,
        },
      });
    } else if (event.type === 'invoice.payment_failed') {
      const inv = event.data.object as { subscription?: string };
      if (typeof inv.subscription === 'string') {
        await prisma.subscription.updateMany({
          where: { externalSubscriptionId: inv.subscription },
          data: { status: SubscriptionStatus.PAST_DUE },
        });
      }
    }

    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}

/**
 * Raw-body Razorpay webhook handler — mount BEFORE express.json() in index.ts.
 */
export async function razorpayWebhookHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const signature = req.headers['x-razorpay-signature'];
    if (typeof signature !== 'string') {
      throw new AppError(400, 'MISSING_SIGNATURE', 'Missing x-razorpay-signature header.');
    }
    const rawStr = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body ?? {});
    const isValid = verifyRazorpayWebhook(rawStr, signature);
    if (!isValid) {
      throw new AppError(400, 'INVALID_SIGNATURE', 'Razorpay webhook signature verification failed.');
    }

    const payload = JSON.parse(rawStr) as {
      event?: string;
      payload?: {
        subscription?: {
          entity?: { id?: string; notes?: { userId?: string; interval?: string } };
        };
      };
    };

    const subEntity = payload.payload?.subscription?.entity;
    const subId = subEntity?.id;
    const userId = subEntity?.notes?.userId;
    const interval =
      subEntity?.notes?.interval === 'ANNUAL' ? BillingInterval.ANNUAL : BillingInterval.MONTHLY;

    if (payload.event === 'subscription.activated' || payload.event === 'subscription.charged') {
      const periodEnd = new Date(
        Date.now() + (interval === BillingInterval.ANNUAL ? 365 : 30) * 24 * 60 * 60 * 1000,
      );
      await prisma.$transaction(async (tx) => {
        if (subId) {
          await tx.payment.updateMany({
            where: { externalPaymentId: subId },
            data: { status: PaymentStatus.SUCCEEDED },
          });
        }
        if (userId) {
          await tx.subscription.upsert({
            where: { userId },
            update: {
              planTier: PlanTier.PREMIUM,
              billingInterval: interval,
              status: SubscriptionStatus.ACTIVE,
              paymentProvider: PaymentProvider.RAZORPAY,
              externalSubscriptionId: subId ?? undefined,
              currentPeriodStart: new Date(),
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
            },
            create: {
              userId,
              planTier: PlanTier.PREMIUM,
              billingInterval: interval,
              status: SubscriptionStatus.ACTIVE,
              paymentProvider: PaymentProvider.RAZORPAY,
              externalSubscriptionId: subId ?? null,
              currentPeriodStart: new Date(),
              currentPeriodEnd: periodEnd,
            },
          });
        }
      });
    } else if (payload.event === 'subscription.cancelled' && subId) {
      await prisma.subscription.updateMany({
        where: { externalSubscriptionId: subId },
        data: {
          planTier: PlanTier.FREE,
          status: SubscriptionStatus.CANCELED,
          cancelAtPeriodEnd: false,
        },
      });
    }

    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}
