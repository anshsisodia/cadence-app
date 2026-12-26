import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { getIntegrationStatus } from '../config/env.js';
import { asyncHandler } from './helpers.js';

export const healthRouter = Router();

healthRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    let dbStatus: 'ok' | 'error' = 'ok';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    res.status(dbStatus === 'ok' ? 200 : 503).json({
      status: dbStatus === 'ok' ? 'ok' : 'degraded',
      db: dbStatus,
      timestamp: new Date().toISOString(),
      integrations: getIntegrationStatus(),
    });
  }),
);

healthRouter.get('/integrations/status', (_req, res) => {
  res.json({
    integrations: getIntegrationStatus(),
  });
});
