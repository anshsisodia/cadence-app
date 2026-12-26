import { Router } from 'express';
import { ContentStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { getTodayDateString } from '../services/gamification.service.js';
import { asyncHandler } from './helpers.js';

export const dashboardRouter = Router();

dashboardRouter.use('/dashboard', requireAuth);

dashboardRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const todayStr = getTodayDateString(profile?.timezone ?? 'Asia/Kolkata');

    // Last 7 days calendar labels
    const last7Dates: string[] = [];
    const baseDate = new Date(`${todayStr}T00:00:00Z`);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(baseDate);
      d.setUTCDate(d.getUTCDate() - i);
      last7Dates.push(d.toISOString().slice(0, 10));
    }

    const [
      todayStreak,
      weekRows,
      recentSessions,
      scoreAgg,
      pronAgg,
      completedLessonIds,
      recommendedRoleplay,
      latestConversation,
      activeRoadmap,
      unreadNotificationsCount,
      mistakeCount,
    ] = await Promise.all([
      prisma.dailyStreak.findUnique({ where: { userId_date: { userId, date: todayStr } } }),
      prisma.dailyStreak.findMany({
        where: { userId, date: { in: last7Dates } },
      }),
      prisma.speakingSession.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { assessment: true },
      }),
      prisma.speechAssessment.aggregate({
        where: { speakingSession: { userId } },
        _avg: {
          fluencyScore: true,
          grammarScore: true,
          vocabularyScore: true,
          overallScore: true,
        },
        _count: { id: true },
      }),
      prisma.speechAssessment.aggregate({
        where: { speakingSession: { userId }, pronunciationScore: { not: null } },
        _avg: { pronunciationScore: true },
      }),
      prisma.lessonProgress.findMany({
        where: { userId, status: 'COMPLETED' },
        select: { lessonId: true },
      }),
      prisma.roleplayScenario.findFirst({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.conversation.findFirst({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      }),
      prisma.learningPlan.findFirst({
        where: { userId, isActive: true },
        orderBy: { generatedAt: 'desc' },
      }),
      prisma.notification.count({
        where: { userId, readAt: null },
      }),
      prisma.grammarMistake.count({
        where: { userId, savedForRevision: true, isMastered: false },
      }),
    ]);

    const completedSet = new Set(completedLessonIds.map((l) => l.lessonId));
    const recommendedLesson = await prisma.lesson.findFirst({
      where: {
        status: ContentStatus.PUBLISHED,
        ...(completedSet.size > 0 ? { id: { notIn: [...completedSet] } } : {}),
      },
      orderBy: [{ course: { orderIndex: 'asc' } }, { orderIndex: 'asc' }],
      include: { course: { select: { id: true, title: true, slug: true } } },
    });

    const weekMap = new Map(weekRows.map((r) => [r.date, r]));
    const weeklyProgress = last7Dates.map((date) => {
      const row = weekMap.get(date);
      return {
        date,
        minutesPracticed: row?.minutesPracticed ?? 0,
        xpEarned: row?.xpEarned ?? 0,
        goalMet: row?.goalMet ?? false,
      };
    });

    const dailyTargetMinutes = profile?.dailyTargetMinutes ?? 15;
    const minutesToday = todayStreak?.minutesPracticed ?? 0;

    res.json({
      profile: {
        fullName: profile?.fullName ?? req.user!.email.split('@')[0],
        currentLevel: profile?.currentLevel ?? 'B1',
        totalXp: profile?.totalXp ?? 0,
        currentStreak: profile?.currentStreak ?? 0,
        longestStreak: profile?.longestStreak ?? 0,
        totalSpeakingMinutes: profile?.totalSpeakingMinutes ?? 0,
        onboardingCompleted: profile?.onboardingCompleted ?? false,
      },
      dailyGoal: {
        targetMinutes: dailyTargetMinutes,
        completedMinutes: minutesToday,
        xpEarnedToday: todayStreak?.xpEarned ?? 0,
        goalMet: todayStreak?.goalMet ?? false,
        progressPct: Math.min(100, Math.round((minutesToday / Math.max(1, dailyTargetMinutes)) * 100)),
      },
      averages: {
        fluency: scoreAgg._avg.fluencyScore !== null ? Math.round(scoreAgg._avg.fluencyScore) : null,
        grammar: scoreAgg._avg.grammarScore !== null ? Math.round(scoreAgg._avg.grammarScore) : null,
        vocabulary: scoreAgg._avg.vocabularyScore !== null ? Math.round(scoreAgg._avg.vocabularyScore) : null,
        overall: scoreAgg._avg.overallScore !== null ? Math.round(scoreAgg._avg.overallScore) : null,
        pronunciation:
          pronAgg._avg.pronunciationScore !== null ? Math.round(pronAgg._avg.pronunciationScore) : null,
        sessionsScored: scoreAgg._count.id,
      },
      recentSessions,
      recommendedLesson,
      recommendedRoleplay,
      latestConversation,
      weeklyProgress,
      activeRoadmap,
      unreadNotificationsCount,
      pendingMistakesCount: mistakeCount,
    });
  }),
);
