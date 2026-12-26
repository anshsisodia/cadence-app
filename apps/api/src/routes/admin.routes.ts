import { Router } from 'express';
import { z } from 'zod';
import {
  ContentStatus,
  Difficulty,
  EnglishLevel,
  GrammarCategory,
  LessonCategory,
  PaymentStatus,
  PlanTier,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, getParam } from './helpers.js';

export const adminRouter = Router();

adminRouter.use('/admin', requireAuth, requireRole(UserRole.ADMIN));

/* -------------------- Overview -------------------- */
adminRouter.get(
  '/admin/overview',
  asyncHandler(async (_req, res) => {
    const [
      totalUsers,
      totalCourses,
      activeSubscriptions,
      premiumSubscriptions,
      totalSessions,
      totalAiCalls,
      errorCount,
      revenueByCurrencyRows,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.course.count(),
      prisma.subscription.count({ where: { status: SubscriptionStatus.ACTIVE } }),
      prisma.subscription.count({
        where: { planTier: PlanTier.PREMIUM, status: SubscriptionStatus.ACTIVE },
      }),
      prisma.speakingSession.count(),
      prisma.aIUsageLog.count(),
      prisma.systemErrorLog.count(),
      prisma.payment.groupBy({
        by: ['currency'],
        where: { status: PaymentStatus.SUCCEEDED },
        _sum: { amountCents: true },
      }),
    ]);

    const revenueByCurrency: Record<string, number> = {};
    for (const row of revenueByCurrencyRows) {
      revenueByCurrency[row.currency] = row._sum.amountCents ?? 0;
    }

    res.json({
      totals: {
        users: totalUsers,
        totalCourses,
        activeSubscriptions,
        premiumSubscriptions,
        sessions: totalSessions,
        aiCalls: totalAiCalls,
        errorCount,
        revenueByCurrency,
      },
    });
  }),
);

/* -------------------- Users -------------------- */
adminRouter.get(
  '/admin/users',
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        email: true,
        role: true,
        authProvider: true,
        emailVerified: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        profile: {
          select: { fullName: true, currentLevel: true, totalXp: true, currentStreak: true },
        },
        subscription: {
          select: { planTier: true, status: true, dailyAiMessagesUsed: true },
        },
      },
    });
    res.json({ users });
  }),
);

const PatchUserSchema = z.object({
  isActive: z.boolean().optional(),
  role: z.nativeEnum(UserRole).optional(),
});

adminRouter.patch(
  '/admin/users/:id',
  asyncHandler(async (req, res) => {
    const body = PatchUserSchema.parse(req.body);
    const id = getParam(req, 'id');

    if (id === req.user!.id) {
      if (body.isActive === false) {
        throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'Admins cannot deactivate their own account.');
      }
      if (body.role !== undefined && body.role !== UserRole.ADMIN) {
        throw new AppError(400, 'CANNOT_DEMOTE_SELF', 'Admins cannot remove their own ADMIN role.');
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: body,
      select: { id: true, email: true, role: true, isActive: true, updatedAt: true },
    });
    res.json({ user: updated });
  }),
);

/* -------------------- Courses CRUD -------------------- */
const CourseCreateSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(1000),
  category: z.nativeEnum(LessonCategory),
  level: z.nativeEnum(EnglishLevel),
  estimatedHours: z.number().positive().max(200).optional(),
  orderIndex: z.number().int().min(0).optional(),
  status: z.nativeEnum(ContentStatus).optional(),
  isPremium: z.boolean().optional(),
});

adminRouter.get(
  '/admin/courses',
  asyncHandler(async (_req, res) => {
    const courses = await prisma.course.findMany({
      orderBy: { orderIndex: 'asc' },
      include: { _count: { select: { lessons: true } } },
    });
    res.json({ courses });
  }),
);

adminRouter.post(
  '/admin/courses',
  asyncHandler(async (req, res) => {
    const body = CourseCreateSchema.parse(req.body);
    const course = await prisma.course.create({ data: body });
    res.status(201).json({ course });
  }),
);

adminRouter.patch(
  '/admin/courses/:id',
  asyncHandler(async (req, res) => {
    const body = CourseCreateSchema.partial().parse(req.body);
    const course = await prisma.course.update({ where: { id: getParam(req, 'id') }, data: body });
    res.json({ course });
  }),
);

adminRouter.delete(
  '/admin/courses/:id',
  asyncHandler(async (req, res) => {
    await prisma.course.delete({ where: { id: getParam(req, 'id') } });
    res.json({ ok: true });
  }),
);

/* -------------------- Lessons CRUD -------------------- */
const LessonCreateSchema = z.object({
  courseId: z.string().min(1),
  slug: z.string().trim().min(2).max(160),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(1000),
  grammarCategory: z.nativeEnum(GrammarCategory).nullable().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  orderIndex: z.number().int().min(0).optional(),
  estimatedMinutes: z.number().int().positive().max(240).optional(),
  xpReward: z.number().int().min(0).max(500).optional(),
  explanation: z.string().min(2),
  examples: z.array(z.record(z.string(), z.unknown())).default([]),
  exercises: z.array(z.record(z.string(), z.unknown())).default([]),
  status: z.nativeEnum(ContentStatus).optional(),
  isPremium: z.boolean().optional(),
});

adminRouter.get(
  '/admin/lessons',
  asyncHandler(async (_req, res) => {
    const lessons = await prisma.lesson.findMany({
      orderBy: [{ courseId: 'asc' }, { orderIndex: 'asc' }],
      include: { course: { select: { title: true, slug: true } } },
    });
    res.json({ lessons });
  }),
);

adminRouter.post(
  '/admin/lessons',
  asyncHandler(async (req, res) => {
    const body = LessonCreateSchema.parse(req.body);
    const lesson = await prisma.lesson.create({
      data: {
        ...body,
        examples: JSON.parse(JSON.stringify(body.examples)),
        exercises: JSON.parse(JSON.stringify(body.exercises)),
      },
    });
    res.status(201).json({ lesson });
  }),
);

adminRouter.patch(
  '/admin/lessons/:id',
  asyncHandler(async (req, res) => {
    const body = LessonCreateSchema.partial().parse(req.body);
    const data: Record<string, unknown> = { ...body };
    if (body.examples !== undefined) data.examples = JSON.parse(JSON.stringify(body.examples));
    if (body.exercises !== undefined) data.exercises = JSON.parse(JSON.stringify(body.exercises));
    const lesson = await prisma.lesson.update({ where: { id: getParam(req, 'id') }, data });
    res.json({ lesson });
  }),
);

adminRouter.delete(
  '/admin/lessons/:id',
  asyncHandler(async (req, res) => {
    await prisma.lesson.delete({ where: { id: getParam(req, 'id') } });
    res.json({ ok: true });
  }),
);

/* -------------------- Vocabulary CRUD -------------------- */
const VocabCreateSchema = z.object({
  word: z.string().trim().min(1).max(120),
  phoneticIpa: z.string().trim().max(120).nullable().optional(),
  partOfSpeech: z.string().trim().min(1).max(40),
  meaning: z.string().trim().min(1).max(600),
  example: z.string().trim().min(1).max(600),
  synonyms: z.array(z.string()).optional(),
  antonyms: z.array(z.string()).optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  isDailyWord: z.boolean().optional(),
  dailyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.nativeEnum(ContentStatus).optional(),
});

adminRouter.get(
  '/admin/vocabulary',
  asyncHandler(async (_req, res) => {
    const words = await prisma.vocabularyWord.findMany({ orderBy: { word: 'asc' }, take: 200 });
    res.json({ words });
  }),
);

adminRouter.post(
  '/admin/vocabulary',
  asyncHandler(async (req, res) => {
    const body = VocabCreateSchema.parse(req.body);
    const word = await prisma.vocabularyWord.create({ data: body });
    res.status(201).json({ word });
  }),
);

adminRouter.patch(
  '/admin/vocabulary/:id',
  asyncHandler(async (req, res) => {
    const body = VocabCreateSchema.partial().parse(req.body);
    const word = await prisma.vocabularyWord.update({ where: { id: getParam(req, 'id') }, data: body });
    res.json({ word });
  }),
);

adminRouter.delete(
  '/admin/vocabulary/:id',
  asyncHandler(async (req, res) => {
    await prisma.vocabularyWord.delete({ where: { id: getParam(req, 'id') } });
    res.json({ ok: true });
  }),
);

/* -------------------- Roleplays CRUD -------------------- */
const RoleplayCreateSchema = z.object({
  slug: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(1000),
  userRole: z.string().trim().min(2).max(160),
  aiRole: z.string().trim().min(2).max(160),
  openingPrompt: z.string().trim().min(2).max(1000),
  systemGuidance: z.string().trim().min(2).max(2000),
  keyObjectives: z.array(z.string()).optional(),
  usefulPhrases: z.array(z.string()).optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  estimatedMins: z.number().int().positive().max(120).optional(),
  isPremium: z.boolean().optional(),
  status: z.nativeEnum(ContentStatus).optional(),
});

adminRouter.get(
  '/admin/roleplays',
  asyncHandler(async (_req, res) => {
    const roleplays = await prisma.roleplayScenario.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ roleplays });
  }),
);

adminRouter.post(
  '/admin/roleplays',
  asyncHandler(async (req, res) => {
    const body = RoleplayCreateSchema.parse(req.body);
    const roleplay = await prisma.roleplayScenario.create({ data: body });
    res.status(201).json({ roleplay });
  }),
);

adminRouter.patch(
  '/admin/roleplays/:id',
  asyncHandler(async (req, res) => {
    const body = RoleplayCreateSchema.partial().parse(req.body);
    const id = getParam(req, 'id');
    const existing = await prisma.roleplayScenario.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'ROLEPLAY_NOT_FOUND', 'Roleplay scenario not found.');
    const roleplay = await prisma.roleplayScenario.update({ where: { id }, data: body });
    res.json({ roleplay });
  }),
);

adminRouter.delete(
  '/admin/roleplays/:id',
  asyncHandler(async (req, res) => {
    await prisma.roleplayScenario.delete({ where: { id: getParam(req, 'id') } });
    res.json({ ok: true });
  }),
);

/* -------------------- Monitoring -------------------- */
adminRouter.get(
  '/admin/subscriptions',
  asyncHandler(async (_req, res) => {
    const subscriptions = await prisma.subscription.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        user: { select: { email: true, role: true } },
      },
    });
    res.json({ subscriptions });
  }),
);

adminRouter.get(
  '/admin/ai-usage',
  asyncHandler(async (_req, res) => {
    const logs = await prisma.aIUsageLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        user: { select: { email: true } },
      },
    });
    res.json({ logs });
  }),
);

adminRouter.get(
  '/admin/errors',
  asyncHandler(async (_req, res) => {
    const errors = await prisma.systemErrorLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ errors });
  }),
);
