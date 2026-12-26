import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { onboardingRouter } from './routes/onboarding.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { tutorRouter } from './routes/tutor.routes.js';
import { speakingRouter } from './routes/speaking.routes.js';
import { learnRouter } from './routes/learn.routes.js';
import { practiceRouter } from './routes/practice.routes.js';
import { progressRouter } from './routes/progress.routes.js';
import {
  billingRouter,
  razorpayWebhookHandler,
  stripeWebhookHandler,
} from './routes/billing.routes.js';
import { adminRouter } from './routes/admin.routes.js';

export const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  }),
);

// Raw-body webhook routes MUST be mounted before express.json()
app.post(
  '/api/v1/billing/webhooks/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhookHandler,
);
app.post(
  '/api/v1/billing/webhooks/razorpay',
  express.raw({ type: 'application/json' }),
  razorpayWebhookHandler,
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(createRateLimiter({ windowMs: 60_000, max: 300, keyPrefix: 'global' }));

// Mount all API routers under /api/v1
app.use('/api/v1', healthRouter);
app.use('/api/v1', authRouter);
app.use('/api/v1', onboardingRouter);
app.use('/api/v1', dashboardRouter);
app.use('/api/v1', tutorRouter);
app.use('/api/v1', speakingRouter);
app.use('/api/v1', learnRouter);
app.use('/api/v1', practiceRouter);
app.use('/api/v1', progressRouter);
app.use('/api/v1', billingRouter);
app.use('/api/v1', adminRouter);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found.`,
    },
  });
});

// Centralized error handler
app.use(errorHandler);

const isDirectExecution = (() => {
  try {
    const currentFile = fileURLToPath(import.meta.url);
    return process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(currentFile);
  } catch {
    return false;
  }
})();

if (isDirectExecution) {
  app.listen(env.PORT, () => {
    console.info(`Cadence API listening on ${env.API_URL} (port ${env.PORT}, env=${env.NODE_ENV})`);
  });
}
