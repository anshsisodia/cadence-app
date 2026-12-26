import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { getTodayDateString } from '../services/gamification.service.js';
import { asyncHandler, getParam } from './helpers.js';

export const progressRouter = Router();

progressRouter.use(['/progress', '/notifications'], requireAuth);

progressRouter.get(
  '/progress/analytics',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const todayStr = getTodayDateString(profile?.timezone ?? 'Asia/Kolkata');

    const [streaksDesc, sessions, mistakesByCategory] = await Promise.all([
      prisma.dailyStreak.findMany({
        where: { userId },
        orderBy: { date: 'desc' },
        take: 30,
      }),
      prisma.speakingSession.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: { assessment: true },
      }),
      prisma.grammarMistake.groupBy({
        by: ['category'],
        where: { userId },
        _count: { category: true },
        orderBy: { _count: { category: 'desc' } },
      }),
    ]);

    const streaks = streaksDesc.slice().reverse();

    // Bucket daily / weekly / monthly speaking minutes
    const baseDate = new Date(`${todayStr}T00:00:00Z`);
    const weekAgo = new Date(baseDate);
    weekAgo.setUTCDate(weekAgo.getUTCDate() - 6);
    const weekAgoStr = weekAgo.toISOString().slice(0, 10);
    const monthAgo = new Date(baseDate);
    monthAgo.setUTCDate(monthAgo.getUTCDate() - 29);
    const monthAgoStr = monthAgo.toISOString().slice(0, 10);

    const todayRow = streaks.find((s) => s.date === todayStr);
    const weeklyMinutes = streaks
      .filter((s) => s.date >= weekAgoStr)
      .reduce((sum, s) => sum + s.minutesPracticed, 0);
    const monthlyMinutes = streaks
      .filter((s) => s.date >= monthAgoStr)
      .reduce((sum, s) => sum + s.minutesPracticed, 0);

    const scored = sessions
      .filter((s) => s.assessment !== null)
      .slice()
      .reverse();

    const scoreTrends = scored.map((s) => ({
      date: s.createdAt.toISOString().slice(0, 10),
      sessionId: s.id,
      topic: s.topic,
      grammar: s.assessment!.grammarScore,
      vocabulary: s.assessment!.vocabularyScore,
      fluency: s.assessment!.fluencyScore,
      pronunciation: s.assessment!.pronunciationScore,
      overall: s.assessment!.overallScore,
      wpm: s.assessment!.speechPaceWpm,
      fillerWordCount: s.assessment!.fillerWordCount,
    }));

    const avg = (vals: number[]) =>
      vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;

    const avgGrammar = avg(scored.map((s) => s.assessment!.grammarScore));
    const avgVocab = avg(scored.map((s) => s.assessment!.vocabularyScore));
    const avgFluency = avg(scored.map((s) => s.assessment!.fluencyScore));
    const avgClarity = avg(scored.map((s) => s.assessment!.clarityScore));
    const pronScores = scored
      .map((s) => s.assessment!.pronunciationScore)
      .filter((v): v is number => v !== null);
    const avgPron = avg(pronScores);

    const metricPairs: Array<{ label: string; score: number }> = [];
    if (avgGrammar !== null) metricPairs.push({ label: 'Grammar Accuracy', score: avgGrammar });
    if (avgVocab !== null) metricPairs.push({ label: 'Vocabulary Range', score: avgVocab });
    if (avgFluency !== null) metricPairs.push({ label: 'Speaking Fluency', score: avgFluency });
    if (avgClarity !== null) metricPairs.push({ label: 'Clarity & Structure', score: avgClarity });
    if (avgPron !== null) metricPairs.push({ label: 'Pronunciation (Phonetic)', score: avgPron });

    metricPairs.sort((a, b) => b.score - a.score);
    const strengths = metricPairs.filter((m) => m.score >= 70).slice(0, 3);
    const weaknesses = metricPairs
      .slice()
      .reverse()
      .filter((m) => m.score < 78)
      .slice(0, 3);

    res.json({
      speakingMinutes: {
        today: todayRow?.minutesPracticed ?? 0,
        weekly: weeklyMinutes,
        monthly: monthlyMinutes,
        allTime: profile?.totalSpeakingMinutes ?? 0,
      },
      averages: {
        grammar: avgGrammar,
        vocabulary: avgVocab,
        fluency: avgFluency,
        clarity: avgClarity,
        pronunciation: avgPron,
      },
      dailySeries: streaks.map((s) => ({
        date: s.date,
        minutesPracticed: s.minutesPracticed,
        xpEarned: s.xpEarned,
        goalMet: s.goalMet,
      })),
      scoreTrends,
      commonMistakes: mistakesByCategory.map((m) => ({
        category: m.category,
        count: m._count.category,
      })),
      strengths,
      weaknesses,
      recentSessions: sessions.slice(0, 15),
    });
  }),
);

progressRouter.get(
  '/progress/gamification',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const todayStr = getTodayDateString(profile?.timezone ?? 'Asia/Kolkata');

    const baseDate = new Date(`${todayStr}T00:00:00Z`);
    const weekAgo = new Date(baseDate);
    weekAgo.setUTCDate(weekAgo.getUTCDate() - 6);
    const weekAgoStr = weekAgo.toISOString().slice(0, 10);

    const [todayDay, weekDays, allAchievements, unlockedRows, recentXp, todaySessions, todayVocab] =
      await Promise.all([
        prisma.dailyStreak.findUnique({ where: { userId_date: { userId, date: todayStr } } }),
        prisma.dailyStreak.findMany({
          where: { userId, date: { gte: weekAgoStr } },
        }),
        prisma.achievement.findMany({ orderBy: { xpReward: 'asc' } }),
        prisma.userAchievement.findMany({ where: { userId } }),
        prisma.xPTransaction.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        prisma.speakingSession.count({
          where: {
            userId,
            createdAt: { gte: new Date(`${todayStr}T00:00:00Z`) },
          },
        }),
        prisma.savedWord.count({
          where: {
            userId,
            lastReviewedAt: { gte: new Date(`${todayStr}T00:00:00Z`) },
          },
        }),
      ]);

    const unlockedMap = new Map(unlockedRows.map((u) => [u.achievementId, u.unlockedAt]));
    const achievements = allAchievements.map((ach) => ({
      ...ach,
      unlocked: unlockedMap.has(ach.id),
      unlockedAt: unlockedMap.get(ach.id) ?? null,
    }));

    const dailyTargetMinutes = profile?.dailyTargetMinutes ?? 15;
    const weeklyTargetMinutes = dailyTargetMinutes * 5;
    const weeklyMinutesDone = weekDays.reduce((sum, d) => sum + d.minutesPracticed, 0);

    const dailyChallenges = [
      {
        id: 'dc-speak',
        title: 'Complete 1 speaking session',
        progress: Math.min(1, todaySessions),
        target: 1,
        completed: todaySessions >= 1,
        xpReward: 20,
      },
      {
        id: 'dc-minutes',
        title: `Practice ${dailyTargetMinutes} minutes today`,
        progress: Math.min(dailyTargetMinutes, todayDay?.minutesPracticed ?? 0),
        target: dailyTargetMinutes,
        completed: (todayDay?.minutesPracticed ?? 0) >= dailyTargetMinutes,
        xpReward: 25,
      },
      {
        id: 'dc-vocab',
        title: 'Review 3 saved flashcards',
        progress: Math.min(3, todayVocab),
        target: 3,
        completed: todayVocab >= 3,
        xpReward: 15,
      },
    ];

    res.json({
      xp: profile?.totalXp ?? 0,
      currentStreak: profile?.currentStreak ?? 0,
      longestStreak: profile?.longestStreak ?? 0,
      today: {
        minutesPracticed: todayDay?.minutesPracticed ?? 0,
        xpEarned: todayDay?.xpEarned ?? 0,
        goalMet: todayDay?.goalMet ?? false,
      },
      weeklyTarget: {
        targetMinutes: weeklyTargetMinutes,
        completedMinutes: weeklyMinutesDone,
        progressPct: Math.min(100, Math.round((weeklyMinutesDone / Math.max(1, weeklyTargetMinutes)) * 100)),
      },
      dailyChallenges,
      achievements,
      recentXpTransactions: recentXp,
    });
  }),
);

progressRouter.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    const unreadCount = notifications.filter((n) => n.readAt === null).length;
    res.json({ notifications, unreadCount });
  }),
);

progressRouter.post(
  '/notifications/:id/read',
  asyncHandler(async (req, res) => {
    const id = getParam(req, 'id');
    const existing = await prisma.notification.findFirst({
      where: { id, userId: req.user!.id },
    });
    if (!existing) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    }
    const updated = await prisma.notification.update({
      where: { id },
      data: { readAt: existing.readAt ?? new Date() },
    });
    res.json({ notification: updated });
  }),
);
