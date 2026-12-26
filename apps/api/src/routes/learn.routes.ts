import { Router } from 'express';
import { z } from 'zod';
import { ContentStatus, Difficulty } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError, PlanLimitError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { awardXpAndStreak, getTodayDateString } from '../services/gamification.service.js';
import {
  asyncHandler,
  generatePersonalizedLearningPlan,
  getOrCreateSubscription,
  getParam,
  isEffectivePremium,
} from './helpers.js';

export const learnRouter = Router();

learnRouter.use('/learn', requireAuth);

const SubmitLessonSchema = z.object({
  answers: z.record(z.string(), z.string()),
});

const ReviewVocabSchema = z.object({
  quality: z.number().int().min(0).max(5),
});

interface LessonExercise {
  id: string;
  type: string;
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
}

function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

learnRouter.get(
  '/learn/courses',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [courses, progressRows] = await Promise.all([
      prisma.course.findMany({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: { orderIndex: 'asc' },
        include: {
          lessons: {
            where: { status: ContentStatus.PUBLISHED },
            orderBy: { orderIndex: 'asc' },
            select: {
              id: true,
              courseId: true,
              slug: true,
              title: true,
              description: true,
              grammarCategory: true,
              difficulty: true,
              orderIndex: true,
              estimatedMinutes: true,
              xpReward: true,
              isPremium: true,
            },
          },
        },
      }),
      prisma.lessonProgress.findMany({ where: { userId } }),
    ]);

    const progressMap = new Map(progressRows.map((p) => [p.lessonId, p]));
    const enriched = courses.map((course) => ({
      ...course,
      lessons: course.lessons.map((lesson) => ({
        ...lesson,
        progress: progressMap.get(lesson.id) ?? null,
      })),
    }));

    res.json({ courses: enriched });
  }),
);

learnRouter.get(
  '/learn/lessons/:id',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const lessonId = getParam(req, 'id');
    const lesson = await prisma.lesson.findFirst({
      where: {
        OR: [{ id: lessonId }, { slug: lessonId }],
        status: ContentStatus.PUBLISHED,
      },
      include: {
        course: { select: { id: true, title: true, slug: true, isPremium: true } },
      },
    });
    if (!lesson) {
      throw new AppError(404, 'LESSON_NOT_FOUND', 'Lesson not found.');
    }

    if (lesson.isPremium || lesson.course.isPremium) {
      const sub = await getOrCreateSubscription(userId);
      if (!isEffectivePremium(sub)) {
        throw new PlanLimitError('This lesson requires a Cadence Premium subscription.');
      }
    }

    const progress = await prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
    });

    res.json({ lesson, progress });
  }),
);

learnRouter.post(
  '/learn/lessons/:id/submit',
  asyncHandler(async (req, res) => {
    const body = SubmitLessonSchema.parse(req.body);
    const userId = req.user!.id;
    const lessonId = getParam(req, 'id');

    const lesson = await prisma.lesson.findFirst({
      where: {
        OR: [{ id: lessonId }, { slug: lessonId }],
        status: ContentStatus.PUBLISHED,
      },
      include: {
        course: { select: { isPremium: true } },
      },
    });
    if (!lesson) {
      throw new AppError(404, 'LESSON_NOT_FOUND', 'Lesson not found.');
    }

    if (lesson.isPremium || lesson.course.isPremium) {
      const sub = await getOrCreateSubscription(userId);
      if (!isEffectivePremium(sub)) {
        throw new PlanLimitError('This lesson requires a Cadence Premium subscription.');
      }
    }

    const exercises = Array.isArray(lesson.exercises)
      ? (lesson.exercises as unknown as LessonExercise[])
      : [];

    const results = exercises.map((ex) => {
      const userAnswer = body.answers[ex.id] ?? '';
      const isCorrect = normalizeAnswer(userAnswer) === normalizeAnswer(ex.answer);
      return {
        id: ex.id,
        question: ex.question,
        userAnswer,
        correctAnswer: ex.answer,
        isCorrect,
        explanation: ex.explanation,
      };
    });

    const correctCount = results.filter((r) => r.isCorrect).length;
    const score = exercises.length > 0 ? Math.round((correctCount / exercises.length) * 100) : 100;
    const passed = score >= 60;

    const existing = await prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
    });

    const progress = await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
      update: {
        status: passed || existing?.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
        score,
        bestScore: Math.max(existing?.bestScore ?? 0, score),
        attempts: { increment: 1 },
        answersJson: JSON.parse(JSON.stringify(body.answers)),
        completedAt: passed ? existing?.completedAt ?? new Date() : existing?.completedAt ?? null,
      },
      create: {
        userId,
        lessonId: lesson.id,
        status: passed ? 'COMPLETED' : 'IN_PROGRESS',
        score,
        bestScore: score,
        attempts: 1,
        answersJson: JSON.parse(JSON.stringify(body.answers)),
        completedAt: passed ? new Date() : null,
      },
    });

    const isFirstCompletion = passed && existing?.status !== 'COMPLETED';
    const xpAward = isFirstCompletion ? lesson.xpReward : Math.round(lesson.xpReward * 0.25);
    const rewards = await awardXpAndStreak({
      userId,
      xpAmount: xpAward,
      minutesPracticed: Math.max(2, Math.round(lesson.estimatedMinutes * 0.5)),
      source: 'LESSON',
      refId: lesson.id,
      note: `${isFirstCompletion ? 'Completed' : 'Practiced'} lesson: ${lesson.title}`,
    });

    res.json({
      score,
      correctCount,
      totalCount: exercises.length,
      passed,
      results,
      progress,
      rewards,
    });
  }),
);

learnRouter.get(
  '/learn/vocabulary',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const rawDiff = typeof req.query.difficulty === 'string' ? req.query.difficulty : '';
    const difficulty = Object.values(Difficulty).includes(rawDiff as Difficulty)
      ? (rawDiff as Difficulty)
      : undefined;

    const todayStr = getTodayDateString();

    const [words, savedRows] = await Promise.all([
      prisma.vocabularyWord.findMany({
        where: {
          status: ContentStatus.PUBLISHED,
          ...(difficulty ? { difficulty } : {}),
          ...(category ? { category } : {}),
          ...(search
            ? {
                OR: [
                  { word: { contains: search, mode: 'insensitive' } },
                  { meaning: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        orderBy: [{ isDailyWord: 'desc' }, { word: 'asc' }],
        take: 100,
      }),
      prisma.savedWord.findMany({ where: { userId } }),
    ]);

    const savedMap = new Map(savedRows.map((s) => [s.vocabularyId, s]));
    const items = words.map((w) => ({
      ...w,
      isDailyToday: w.isDailyWord || w.dailyDate === todayStr,
      isSaved: savedMap.has(w.id),
      savedState: savedMap.get(w.id) ?? null,
    }));

    // Ensure at least one daily word is highlighted deterministically if none flagged today
    if (items.length > 0 && !items.some((i) => i.isDailyToday)) {
      const dayIdx = new Date().getDate() % items.length;
      items[dayIdx].isDailyToday = true;
    }

    res.json({ words: items });
  }),
);

learnRouter.post(
  '/learn/vocabulary/:id/save',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const vocabularyId = getParam(req, 'id');
    const word = await prisma.vocabularyWord.findUnique({ where: { id: vocabularyId } });
    if (!word) {
      throw new AppError(404, 'WORD_NOT_FOUND', 'Vocabulary word not found.');
    }

    const saved = await prisma.savedWord.upsert({
      where: { userId_vocabularyId: { userId, vocabularyId } },
      update: {},
      create: { userId, vocabularyId },
      include: { vocabulary: true },
    });

    res.status(201).json({ savedWord: saved });
  }),
);

learnRouter.delete(
  '/learn/vocabulary/:id/save',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const vocabularyId = getParam(req, 'id');
    await prisma.savedWord.deleteMany({
      where: { userId, vocabularyId },
    });
    res.json({ ok: true });
  }),
);

learnRouter.get(
  '/learn/vocabulary/saved',
  asyncHandler(async (req, res) => {
    const now = new Date();
    const savedWords = await prisma.savedWord.findMany({
      where: { userId: req.user!.id },
      orderBy: { nextReviewAt: 'asc' },
      include: { vocabulary: true },
    });
    const dueCards = savedWords.filter((s) => s.nextReviewAt <= now);
    res.json({ savedWords, dueCards, dueCount: dueCards.length });
  }),
);

learnRouter.post(
  '/learn/vocabulary/:id/review',
  asyncHandler(async (req, res) => {
    const body = ReviewVocabSchema.parse(req.body);
    const userId = req.user!.id;
    const vocabularyId = getParam(req, 'id');

    const existing = await prisma.savedWord.findUnique({
      where: { userId_vocabularyId: { userId, vocabularyId } },
    });
    if (!existing) {
      throw new AppError(404, 'SAVED_WORD_NOT_FOUND', 'Save this word to your deck before reviewing.');
    }

    // Standard SM-2 spaced repetition algorithm
    const q = body.quality;
    let masteryLevel = existing.masteryLevel;
    let easeFactor = existing.easeFactor;
    let intervalDays = existing.intervalDays;

    if (q < 3) {
      masteryLevel = 0;
      intervalDays = 1;
    } else {
      masteryLevel = Math.min(5, masteryLevel + 1);
      if (masteryLevel === 1) intervalDays = 1;
      else if (masteryLevel === 2) intervalDays = 6;
      else intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }

    easeFactor = Math.max(1.3, Number((easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)));
    const nextReviewAt = new Date(Date.now() + intervalDays * 24 * 60 * 60 * 1000);

    const updated = await prisma.savedWord.update({
      where: { id: existing.id },
      data: {
        masteryLevel,
        easeFactor,
        intervalDays,
        reviewCount: { increment: 1 },
        nextReviewAt,
        lastReviewedAt: new Date(),
      },
      include: { vocabulary: true },
    });

    const rewards = await awardXpAndStreak({
      userId,
      xpAmount: q >= 3 ? 8 : 3,
      minutesPracticed: 0,
      source: 'VOCAB_REVIEW',
      refId: updated.id,
      note: `Reviewed vocabulary word: ${updated.vocabulary.word}`,
    });

    res.json({ savedWord: updated, rewards });
  }),
);

learnRouter.get(
  '/learn/roadmap',
  asyncHandler(async (req, res) => {
    let plan = await prisma.learningPlan.findFirst({
      where: { userId: req.user!.id, isActive: true },
      orderBy: { generatedAt: 'desc' },
    });
    if (!plan) {
      plan = await generatePersonalizedLearningPlan(req.user!.id);
    }
    res.json({ learningPlan: plan });
  }),
);

learnRouter.post(
  '/learn/roadmap/regenerate',
  asyncHandler(async (req, res) => {
    const plan = await generatePersonalizedLearningPlan(req.user!.id);
    res.json({ learningPlan: plan });
  }),
);
