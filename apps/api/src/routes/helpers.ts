import type { NextFunction, Request, Response, RequestHandler } from 'express';
import {
  EnglishLevel,
  PlanTier,
  type LearningGoal,
  type Subscription,
  type User,
  type UserProfile,
} from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env, getIntegrationStatus } from '../config/env.js';
import { PLAN_PRICING } from '../providers/payment.provider.js';
import { getTodayDateString } from '../services/gamification.service.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function sanitizeUser(
  user: User & {
    profile?: UserProfile | null;
    goals?: LearningGoal[];
    subscription?: Subscription | null;
  },
) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    authProvider: user.authProvider,
    emailVerified: user.emailVerified,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    profile: user.profile ?? null,
    goals: user.goals ?? [],
    subscription: user.subscription
      ? {
          id: user.subscription.id,
          planTier: user.subscription.planTier,
          billingInterval: user.subscription.billingInterval,
          status: user.subscription.status,
          paymentProvider: user.subscription.paymentProvider,
          currentPeriodStart: user.subscription.currentPeriodStart,
          currentPeriodEnd: user.subscription.currentPeriodEnd,
          cancelAtPeriodEnd: user.subscription.cancelAtPeriodEnd,
          dailyAiMessagesUsed: user.subscription.dailyAiMessagesUsed,
          dailyVoiceMinutesUsed: user.subscription.dailyVoiceMinutesUsed,
          usageDate: user.subscription.usageDate,
          limits: PLAN_PRICING[user.subscription.planTier],
        }
      : null,
  };
}

export async function getFullUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      profile: true,
      goals: { orderBy: { priority: 'asc' } },
      subscription: true,
    },
  });
  if (!user) return null;
  return {
    ...sanitizeUser(user),
    integrations: getIntegrationStatus(),
  };
}

export async function getOrCreateSubscription(userId: string, timeZone?: string): Promise<Subscription> {
  const today = getTodayDateString(timeZone);
  let sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub) {
    sub = await prisma.subscription.create({
      data: {
        userId,
        planTier: PlanTier.FREE,
        status: 'ACTIVE',
        usageDate: today,
      },
    });
  } else if (sub.usageDate !== today) {
    sub = await prisma.subscription.update({
      where: { id: sub.id },
      data: {
        usageDate: today,
        dailyAiMessagesUsed: 0,
        dailyVoiceMinutesUsed: 0,
      },
    });
  }
  return sub;
}

export function isEffectivePremium(sub: Subscription | null | undefined): boolean {
  if (env.FREE_ACCESS_MODE) return true;
  if (!sub) return false;
  if (sub.planTier !== PlanTier.PREMIUM) return false;
  if (sub.status !== 'ACTIVE' && sub.status !== 'TRIALING') return false;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < Date.now()) return false;
  return true;
}

export interface RoadmapWeeklyTask {
  week: number;
  title: string;
  focus: string;
  dailyRoutine: Array<{ day: string; task: string; minutes: number; type: string }>;
}

export async function generatePersonalizedLearningPlan(userId: string) {
  const [profile, goals, recentMistakes] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.learningGoal.findMany({ where: { userId }, orderBy: { priority: 'asc' } }),
    prisma.grammarMistake.groupBy({
      by: ['category'],
      where: { userId, isMastered: false },
      _count: { category: true },
      orderBy: { _count: { category: 'desc' } },
      take: 3,
    }),
  ]);

  const level: EnglishLevel = profile?.currentLevel ?? EnglishLevel.B1;
  const dailyTargetMin = profile?.dailyTargetMinutes ?? 15;
  const goalLabels = goals.map((g) => g.label);
  const mistakeFocus = recentMistakes.map((m) => m.category.replace('_', ' '));
  const focusAreas = [
    ...new Set([
      ...mistakeFocus,
      ...(profile?.difficulties ?? []).slice(0, 2),
      ...goalLabels.slice(0, 2),
      'Speaking Fluency',
    ]),
  ].slice(0, 5);

  const primaryGoal = goalLabels[0] ?? 'Confident Everyday Speaking';
  const speakMin = Math.max(5, Math.round(dailyTargetMin * 0.45));
  const studyMin = Math.max(4, Math.round(dailyTargetMin * 0.3));
  const reviewMin = Math.max(3, dailyTargetMin - speakMin - studyMin);

  const weeklyTasks: RoadmapWeeklyTask[] = [
    {
      week: 1,
      title: 'Foundations & Filler Control',
      focus: focusAreas[0] ?? 'Core Fluency',
      dailyRoutine: [
        { day: 'Mon', task: `Complete a ${level} grammar lesson & save tricky rules`, minutes: studyMin, type: 'lesson' },
        { day: 'Tue', task: 'Run a 3-minute free speaking check-in (pause instead of "um")', minutes: speakMin, type: 'speaking' },
        { day: 'Wed', task: 'Practice 1 workplace or everyday roleplay scenario', minutes: speakMin, type: 'roleplay' },
        { day: 'Thu', task: 'Review saved flashcards with SM-2 spaced repetition', minutes: reviewMin, type: 'vocabulary' },
        { day: 'Fri', task: 'Fix 3 flagged mistakes from your mistake notebook', minutes: studyMin, type: 'grammar' },
        { day: 'Sat', task: 'Try a short IELTS Part 1 warm-up set', minutes: speakMin, type: 'ielts' },
        { day: 'Sun', task: 'Weekly speaking recap & reflection', minutes: reviewMin, type: 'review' },
      ],
    },
    {
      week: 2,
      title: 'Sentence Structure & Clarity',
      focus: focusAreas[1] ?? 'Grammar Accuracy',
      dailyRoutine: [
        { day: 'Mon', task: 'Study tenses or prepositions lesson in Grammar Academy', minutes: studyMin, type: 'lesson' },
        { day: 'Tue', task: 'Deliver a crisp 60-second self-introduction without fillers', minutes: speakMin, type: 'speaking' },
        { day: 'Wed', task: 'Roleplay: handle a realistic follow-up question calmly', minutes: speakMin, type: 'roleplay' },
        { day: 'Thu', task: 'Add 5 high-impact verbs to your saved vocabulary deck', minutes: reviewMin, type: 'vocabulary' },
        { day: 'Fri', task: 'Master 3 recurring grammar mistakes', minutes: studyMin, type: 'grammar' },
        { day: 'Sat', task: 'Record an IELTS Part 2 cue card story', minutes: speakMin, type: 'ielts' },
        { day: 'Sun', task: 'Review WPM pace trend (target 120–160 WPM)', minutes: reviewMin, type: 'review' },
      ],
    },
    {
      week: 3,
      title: 'Real-World Pressure Practice',
      focus: primaryGoal,
      dailyRoutine: [
        { day: 'Mon', task: 'Work through an intermediate communication lesson', minutes: studyMin, type: 'lesson' },
        { day: 'Tue', task: 'Explain a past challenge using Situation–Action–Result', minutes: speakMin, type: 'speaking' },
        { day: 'Wed', task: 'Complete an intermediate interview or presentation roleplay', minutes: speakMin, type: 'roleplay' },
        { day: 'Thu', task: 'Complete all due spaced-repetition flashcards', minutes: reviewMin, type: 'vocabulary' },
        { day: 'Fri', task: 'Drill articles, modals, and subject-verb agreement', minutes: studyMin, type: 'grammar' },
        { day: 'Sat', task: 'Tackle IELTS Part 3 opinion questions with reasons', minutes: speakMin, type: 'ielts' },
        { day: 'Sun', task: 'Audit your progress analytics & adjust target', minutes: reviewMin, type: 'review' },
      ],
    },
    {
      week: 4,
      title: 'Fluency Polish & Assessment',
      focus: 'Sustained Confidence',
      dailyRoutine: [
        { day: 'Mon', task: 'Complete an advanced phrasing or idiom lesson', minutes: studyMin, type: 'lesson' },
        { day: 'Tue', task: 'Speak continuously for 2 minutes on an unseen prompt', minutes: speakMin, type: 'speaking' },
        { day: 'Wed', task: 'Run a challenging negotiation or debate roleplay', minutes: speakMin, type: 'roleplay' },
        { day: 'Thu', task: 'Use 5 mastered words inside spoken sentences', minutes: reviewMin, type: 'vocabulary' },
        { day: 'Fri', task: 'Clear remaining revision items in Mistake Notebook', minutes: studyMin, type: 'grammar' },
        { day: 'Sat', task: 'Run a timed practice session & inspect band estimate', minutes: speakMin, type: 'ielts' },
        { day: 'Sun', task: 'Celebrate streak & regenerate next month’s roadmap', minutes: reviewMin, type: 'review' },
      ],
    },
  ];

  const monthlyGoals = [
    { id: 'm1', title: `Complete ${dailyTargetMin} min/day at least 5 days per week`, metric: 'consistency' },
    { id: 'm2', title: 'Cut filler words below 3% of total spoken words', metric: 'fluency' },
    { id: 'm3', title: 'Save and review 20 high-frequency words with SM-2', metric: 'vocabulary' },
    { id: 'm4', title: 'Master 8 recurring grammar mistakes from real sessions', metric: 'grammar' },
  ];

  await prisma.learningPlan.updateMany({
    where: { userId, isActive: true },
    data: { isActive: false },
  });

  return prisma.learningPlan.create({
    data: {
      userId,
      title: `${level} Personalized Roadmap: ${primaryGoal}`,
      summary: `A 4-week, ${dailyTargetMin}-minute daily plan calibrated to CEFR ${level} with emphasis on ${focusAreas.slice(0, 3).join(', ')}.`,
      level,
      dailyTargetMin,
      weeklyTasks: JSON.parse(JSON.stringify(weeklyTasks)),
      monthlyGoals: JSON.parse(JSON.stringify(monthlyGoals)),
      focusAreas,
      isActive: true,
    },
  });
}

/**
 * Computes honest word-level transcript similarity (0–100) between target and recognized text.
 * NOTE: This is NOT a phoneme/acoustic pronunciation score.
 */
export function computeTranscriptSimilarity(targetText: string, recognizedText: string): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const targetWords = norm(targetText);
  const spokenWords = norm(recognizedText);
  if (targetWords.length === 0 || spokenWords.length === 0) return 0;

  const targetCounts = new Map<string, number>();
  for (const w of targetWords) {
    targetCounts.set(w, (targetCounts.get(w) ?? 0) + 1);
  }

  let matched = 0;
  for (const w of spokenWords) {
    const remaining = targetCounts.get(w) ?? 0;
    if (remaining > 0) {
      matched += 1;
      targetCounts.set(w, remaining - 1);
    }
  }

  const precision = matched / spokenWords.length;
  const recall = matched / targetWords.length;
  if (precision + recall === 0) return 0;
  const f1 = (2 * precision * recall) / (precision + recall);
  return Math.round(Math.min(100, Math.max(0, f1 * 100)));
}

export function getParam(req: Request, key: string): string {
  const value = req.params[key];
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}
