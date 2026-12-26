import { Router } from 'express';
import { z } from 'zod';
import { AuthProvider, EnglishAccent, EnglishLevel, PlanTier, SubscriptionStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import {
  generateOpaqueToken,
  hashPassword,
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { verifyGoogleIdToken } from '../providers/google-auth.provider.js';
import { getTodayDateString } from '../services/gamification.service.js';
import { asyncHandler, getFullUser, sanitizeUser } from './helpers.js';

export const authRouter = Router();

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'auth' });

const RegisterSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(1).max(120),
});

const LoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(128),
});

const GoogleSchema = z.object({
  idToken: z.string().min(10),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const LogoutSchema = z.object({
  refreshToken: z.string().optional(),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email().max(180),
});

const ResetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

const ProfilePatchSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  nativeLanguage: z.string().trim().min(1).max(60).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  preferredAccent: z.nativeEnum(EnglishAccent).optional(),
  dailyTargetMinutes: z.number().int().min(5).max(180).optional(),
  difficulties: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  careerGoal: z.string().trim().max(300).nullable().optional(),
  personalGoal: z.string().trim().max(300).nullable().optional(),
  reminderEnabled: z.boolean().optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  micPermissionGranted: z.boolean().optional(),
  themePreference: z.enum(['light', 'dark', 'system']).optional(),
  currentLevel: z.nativeEnum(EnglishLevel).optional(),
});

async function issueAuthSession(user: { id: string; email: string; role: 'USER' | 'ADMIN' }) {
  const accessToken = signAccessToken(user);
  const { token: refreshToken, expiresAt } = signRefreshToken(user.id);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt,
    },
  });

  const fullUser = await prisma.user.findUnique({
    where: { id: user.id },
    include: {
      profile: true,
      goals: { orderBy: { priority: 'asc' } },
      subscription: true,
    },
  });

  return {
    accessToken,
    refreshToken,
    user: fullUser ? sanitizeUser(fullUser) : null,
  };
}

authRouter.post(
  '/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = RegisterSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: hashPassword(body.password),
        authProvider: AuthProvider.EMAIL,
        lastLoginAt: new Date(),
        profile: {
          create: {
            fullName: body.fullName,
          },
        },
        subscription: {
          create: {
            planTier: PlanTier.FREE,
            status: SubscriptionStatus.ACTIVE,
            usageDate: getTodayDateString(),
          },
        },
      },
      select: { id: true, email: true, role: true },
    });

    const session = await issueAuthSession(user);
    res.status(201).json(session);
  }),
);

authRouter.post(
  '/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = LoginSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash || !verifyPassword(body.password, user.passwordHash)) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    }
    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account has been deactivated.');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session = await issueAuthSession({ id: user.id, email: user.email, role: user.role });
    res.json(session);
  }),
);

authRouter.post(
  '/auth/google',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = GoogleSchema.parse(req.body);
    const identity = await verifyGoogleIdToken(body.idToken);

    let user = await prisma.user.findFirst({
      where: { OR: [{ googleSub: identity.sub }, { email: identity.email }] },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: identity.email,
          googleSub: identity.sub,
          authProvider: AuthProvider.GOOGLE,
          emailVerified: true,
          lastLoginAt: new Date(),
          profile: {
            create: {
              fullName: identity.name,
              avatarUrl: identity.picture ?? null,
            },
          },
          subscription: {
            create: {
              planTier: PlanTier.FREE,
              status: SubscriptionStatus.ACTIVE,
              usageDate: getTodayDateString(),
            },
          },
        },
      });
    } else {
      if (!user.isActive) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account has been deactivated.');
      }
      if (user.googleSub && user.googleSub !== identity.sub) {
        throw new AppError(
          409,
          'GOOGLE_ACCOUNT_MISMATCH',
          'This email is already linked to a different Google account.',
        );
      }
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          googleSub: user.googleSub ?? identity.sub,
          emailVerified: true,
          lastLoginAt: new Date(),
        },
      });
    }

    const session = await issueAuthSession({ id: user.id, email: user.email, role: user.role });
    res.json(session);
  }),
);

authRouter.post(
  '/auth/refresh',
  asyncHandler(async (req, res) => {
    const body = RefreshSchema.parse(req.body);
    let payload;
    try {
      payload = verifyRefreshToken(body.refreshToken);
    } catch {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired.');
    }

    const tokenHash = sha256(body.refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      throw new AppError(401, 'REFRESH_TOKEN_REVOKED', 'Refresh token has been revoked or expired.');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account not found or deactivated.');
    }

    // Rotate refresh token atomically (prevents double-spend race)
    const accessToken = signAccessToken(user);
    const { token: refreshToken, expiresAt } = signRefreshToken(user.id);

    await prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) {
        throw new AppError(401, 'REFRESH_TOKEN_REVOKED', 'Refresh token has already been used or revoked.');
      }
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(refreshToken),
          expiresAt,
        },
      });
    });

    const fullUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        profile: true,
        goals: { orderBy: { priority: 'asc' } },
        subscription: true,
      },
    });

    res.json({
      accessToken,
      refreshToken,
      user: fullUser ? sanitizeUser(fullUser) : null,
    });
  }),
);

authRouter.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const body = LogoutSchema.parse(req.body ?? {});
    if (body.refreshToken) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: sha256(body.refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/auth/forgot-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = ForgotPasswordSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });

    if (user) {
      const rawToken = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(rawToken),
          expiresAt,
        },
      });
      if (env.NODE_ENV === 'development') {
        console.info(
          `[dev password-reset] Token generated for user ${user.id} (expires ${expiresAt.toISOString()}). Configure SMTP_* to send emails.`,
        );
      }
    }

    // Never reveal whether the email exists
    res.json({
      ok: true,
      message: 'If an account matches that email, password reset instructions have been prepared.',
    });
  }),
);

authRouter.post(
  '/auth/reset-password',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = ResetPasswordSchema.parse(req.body);
    const tokenHash = sha256(body.token);
    const resetRecord = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt.getTime() < Date.now()) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid or has expired.');
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash: hashPassword(body.newPassword) },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
  }),
);

authRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const full = await getFullUser(req.user!.id);
    if (!full) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    res.json(full);
  }),
);

authRouter.patch(
  '/auth/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = ProfilePatchSchema.parse(req.body);
    await prisma.userProfile.upsert({
      where: { userId: req.user!.id },
      update: body,
      create: {
        userId: req.user!.id,
        fullName: body.fullName ?? req.user!.email.split('@')[0],
        ...body,
      },
    });
    const full = await getFullUser(req.user!.id);
    res.json(full);
  }),
);
