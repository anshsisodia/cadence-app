import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, _res: Response, next: NextFunction): void => {
    const now = Date.now();
    const identity = req.user?.id ?? req.ip ?? 'anon';
    const key = `${options.keyPrefix}:${identity}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
          { retryAfterSec },
        ),
      );
      return;
    }

    existing.count += 1;
    next();
  };
}
