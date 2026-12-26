import { Router } from 'express';
import { z } from 'zod';
import { EnglishAccent, EnglishLevel, SpeakingSessionType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { analyzeTranscriptDeterministic } from '../services/assessment.service.js';
import { awardXpAndStreak } from '../services/gamification.service.js';
import { asyncHandler, generatePersonalizedLearningPlan } from './helpers.js';

export const onboardingRouter = Router();

onboardingRouter.use('/onboarding', requireAuth);

const ObjectiveSchema = z.union([
  z.string().trim().min(1).max(80),
  z.object({
    code: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(100),
    priority: z.number().int().min(1).max(10).optional(),
  }),
]);

const StepSchema = z.object({
  step: z.number().int().min(1).max(12).optional(),
  fullName: z.string().trim().min(1).max(120).optional(),
  objectives: z.array(ObjectiveSchema).max(8).optional(),
  currentLevel: z.nativeEnum(EnglishLevel).optional(),
  dailyTargetMinutes: z.number().int().min(5).max(180).optional(),
  preferredAccent: z.nativeEnum(EnglishAccent).optional(),
  difficulties: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  careerGoal: z.string().trim().max(300).nullable().optional(),
  personalGoal: z.string().trim().max(300).nullable().optional(),
  micPermissionGranted: z.boolean().optional(),
});

const AssessmentSchema = z.object({
  transcript: z.string().trim().min(1).max(10000),
  durationSeconds: z.number().min(1).max(3600),
});

onboardingRouter.post(
  '/onboarding/step',
  asyncHandler(async (req, res) => {
    const body = StepSchema.parse(req.body);
    const userId = req.user!.id;

    const existingProfile = await prisma.userProfile.findUnique({ where: { userId } });
    const profileUpdate: Record<string, unknown> = {};
    if (body.step !== undefined) {
      profileUpdate.onboardingStep = Math.max(existingProfile?.onboardingStep ?? 1, body.step);
    }
    if (body.fullName !== undefined) profileUpdate.fullName = body.fullName;
    if (body.currentLevel !== undefined) profileUpdate.currentLevel = body.currentLevel;
    if (body.dailyTargetMinutes !== undefined) profileUpdate.dailyTargetMinutes = body.dailyTargetMinutes;
    if (body.preferredAccent !== undefined) profileUpdate.preferredAccent = body.preferredAccent;
    if (body.difficulties !== undefined) profileUpdate.difficulties = body.difficulties;
    if (body.careerGoal !== undefined) profileUpdate.careerGoal = body.careerGoal;
    if (body.personalGoal !== undefined) profileUpdate.personalGoal = body.personalGoal;
    if (body.micPermissionGranted !== undefined) {
      profileUpdate.micPermissionGranted = body.micPermissionGranted;
    }

    const profile = await prisma.userProfile.upsert({
      where: { userId },
      update: profileUpdate,
      create: {
        userId,
        fullName: body.fullName ?? req.user!.email.split('@')[0],
        ...profileUpdate,
      },
    });

    if (body.objectives) {
      const normalized = body.objectives.map((obj, idx) =>
        typeof obj === 'string'
          ? {
              code: obj.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || `goal-${idx + 1}`,
              label: obj,
              priority: idx + 1,
            }
          : {
              code: obj.code,
              label: obj.label,
              priority: obj.priority ?? idx + 1,
            },
      );

      await prisma.$transaction([
        prisma.learningGoal.deleteMany({ where: { userId } }),
        prisma.learningGoal.createMany({
          data: normalized.map((g) => ({ userId, code: g.code, label: g.label, priority: g.priority })),
          skipDuplicates: true,
        }),
      ]);
    }

    const goals = await prisma.learningGoal.findMany({
      where: { userId },
      orderBy: { priority: 'asc' },
    });

    res.json({ profile, goals });
  }),
);

onboardingRouter.post(
  '/onboarding/assessment',
  asyncHandler(async (req, res) => {
    const body = AssessmentSchema.parse(req.body);
    const userId = req.user!.id;

    const report = analyzeTranscriptDeterministic({
      transcript: body.transcript,
      durationSeconds: body.durationSeconds,
    });

    const assessment = await prisma.learningAssessment.create({
      data: {
        userId,
        assessmentType: 'INITIAL',
        estimatedLevel: report.estimatedCefr,
        fluencyScore: report.fluencyScore,
        grammarScore: report.grammarScore,
        vocabularyScore: report.vocabularyScore,
        pronunciationScore: report.pronunciationScore,
        confidenceScore: report.clarityScore,
        transcript: body.transcript,
        notes: report.pronunciationStatus === 'PROVIDER_NOT_CONFIGURED'
          ? 'Phonetic pronunciation scoring unavailable (Azure Speech not configured). Scores reflect deterministic text and pace analysis.'
          : 'Assessed with Azure Speech phonetic scoring.',
        providerUsed: 'deterministic-text-analyzer',
        phoneticAvailable: report.pronunciationScore !== null,
      },
    });

    const speakingSession = await prisma.speakingSession.create({
      data: {
        userId,
        sessionType: SpeakingSessionType.INITIAL_ASSESSMENT,
        topic: 'Initial Speaking Assessment',
        promptText: 'Introduce yourself and share one goal you are working toward this year.',
        transcript: body.transcript,
        durationSeconds: Math.round(body.durationSeconds),
        wordCount: report.wordCount,
        assessment: {
          create: {
            grammarScore: report.grammarScore,
            vocabularyScore: report.vocabularyScore,
            pronunciationScore: report.pronunciationScore,
            pronunciationStatus: report.pronunciationStatus,
            fluencyScore: report.fluencyScore,
            speechPaceWpm: report.speechPaceWpm,
            speechPaceScore: report.speechPaceScore,
            sentenceStructureScore: report.sentenceStructureScore,
            fillerWordCount: report.fillerWordCount,
            fillerWordsJson: report.fillerWords,
            hesitationCount: report.hesitationCount,
            clarityScore: report.clarityScore,
            overallScore: report.overallScore,
            estimatedCefr: report.estimatedCefr,
            explanationsJson: report.explanations,
            strengths: report.strengths,
            improvements: report.improvements,
          },
        },
      },
      include: { assessment: true },
    });

    if (report.detectedMistakes.length > 0) {
      await prisma.grammarMistake.createMany({
        data: report.detectedMistakes.map((m) => ({
          userId,
          speakingSessionId: speakingSession.id,
          originalSentence: m.originalSentence,
          correctedSentence: m.correctedSentence,
          explanation: m.explanation,
          category: m.category,
          alternativeExpression: m.alternativeExpression,
          pronunciationHint: m.pronunciationHint ?? null,
          savedForRevision: true,
        })),
      });
    }

    await prisma.userProfile.update({
      where: { userId },
      data: { currentLevel: report.estimatedCefr },
    });

    const rewards = await awardXpAndStreak({
      userId,
      xpAmount: 40,
      minutesPracticed: Math.max(1, Math.round(body.durationSeconds / 60)),
      source: 'VOICE_CALL',
      refId: speakingSession.id,
      note: 'Completed initial speaking assessment',
    });

    res.status(201).json({
      assessment,
      speakingSession,
      report,
      rewards,
    });
  }),
);

onboardingRouter.post(
  '/onboarding/complete',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;

    const profile = await prisma.userProfile.update({
      where: { userId },
      data: {
        onboardingCompleted: true,
        onboardingStep: 11,
      },
    });

    const learningPlan = await generatePersonalizedLearningPlan(userId);

    res.json({
      profile,
      learningPlan,
    });
  }),
);
