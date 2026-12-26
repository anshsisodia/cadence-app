import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { MistakeCategory, SpeakingSessionType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { pronunciationProvider } from '../providers/pronunciation.provider.js';
import { savePermittedAudio } from '../providers/storage.provider.js';
import { analyzeTranscriptDeterministic } from '../services/assessment.service.js';
import { awardXpAndStreak } from '../services/gamification.service.js';
import { asyncHandler, computeTranscriptSimilarity, getParam } from './helpers.js';

export const speakingRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

speakingRouter.use(['/speaking', '/mistakes', '/pronunciation'], requireAuth);

const AnalyzeSchema = z.object({
  transcript: z.string().trim().min(1).max(20000),
  durationSeconds: z.coerce.number().min(1).max(7200),
  sessionType: z.nativeEnum(SpeakingSessionType).default(SpeakingSessionType.FREE_PRACTICE),
  topic: z.string().trim().min(1).max(200).default('Free Speaking Practice'),
  promptText: z.string().trim().max(1000).optional(),
  conversationId: z.string().trim().min(1).optional(),
  hesitationCount: z.coerce.number().int().min(0).max(500).optional(),
  audioConsent: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

const PatchMistakeSchema = z.object({
  savedForRevision: z.boolean().optional(),
  isMastered: z.boolean().optional(),
  incrementPractice: z.boolean().optional(),
});

const PronunciationSchema = z.object({
  targetText: z.string().trim().min(1).max(500),
  recognizedText: z.string().trim().max(500).optional(),
  attemptType: z.enum(['WORD', 'SENTENCE']).default('SENTENCE'),
  isDifficult: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === true || v === 'true')),
});

speakingRouter.post(
  '/speaking/analyze',
  upload.single('audio'),
  asyncHandler(async (req, res) => {
    const body = AnalyzeSchema.parse(req.body);
    const userId = req.user!.id;

    if (body.conversationId) {
      const conv = await prisma.conversation.findFirst({
        where: { id: body.conversationId, userId },
        select: { id: true },
      });
      if (!conv) {
        throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Linked conversation not found.');
      }
    }

    let audioObjectKey: string | null = null;
    if (req.file && body.audioConsent) {
      const ext = req.file.originalname.split('.').pop() || 'webm';
      const stored = await savePermittedAudio({
        userId,
        buffer: req.file.buffer,
        extension: ext,
      });
      audioObjectKey = stored.objectKey;
    }

    // Check Azure pronunciation honestly (returns available: false, null scores if unset)
    let phoneticScore: number | null = null;
    if (req.file && pronunciationProvider.isConfigured()) {
      const pron = await pronunciationProvider.assess({
        audioBuffer: req.file.buffer,
        contentType: req.file.mimetype || 'audio/wav',
        referenceText: body.transcript,
        userId,
      });
      phoneticScore = pron.pronunciationScore;
    }

    const report = analyzeTranscriptDeterministic({
      transcript: body.transcript,
      durationSeconds: body.durationSeconds,
      hesitationCount: body.hesitationCount,
      phoneticScore,
    });

    const session = await prisma.speakingSession.create({
      data: {
        userId,
        conversationId: body.conversationId ?? null,
        sessionType: body.sessionType,
        topic: body.topic,
        promptText: body.promptText ?? null,
        transcript: body.transcript,
        audioObjectKey,
        audioConsent: Boolean(body.audioConsent && req.file),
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

    const createdMistakes =
      report.detectedMistakes.length > 0
        ? await Promise.all(
            report.detectedMistakes.map((m) =>
              prisma.grammarMistake.create({
                data: {
                  userId,
                  speakingSessionId: session.id,
                  originalSentence: m.originalSentence,
                  correctedSentence: m.correctedSentence,
                  explanation: m.explanation,
                  category: m.category,
                  alternativeExpression: m.alternativeExpression,
                  pronunciationHint: m.pronunciationHint ?? null,
                  savedForRevision: true,
                },
              }),
            ),
          )
        : [];

    const minutesPracticed = Math.max(1, Math.round(body.durationSeconds / 60));
    const xpAmount = Math.max(15, Math.min(80, Math.round(15 + report.overallScore * 0.35)));
    const rewards = await awardXpAndStreak({
      userId,
      xpAmount,
      minutesPracticed,
      source: body.sessionType === SpeakingSessionType.ROLEPLAY ? 'ROLEPLAY' : 'VOICE_CALL',
      refId: session.id,
      note: `Analyzed speaking session: ${body.topic}`,
    });

    res.status(201).json({
      session,
      assessment: session.assessment,
      mistakes: createdMistakes,
      report,
      rewards,
    });
  }),
);

speakingRouter.get(
  '/speaking/sessions',
  asyncHandler(async (req, res) => {
    const sessions = await prisma.speakingSession.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        assessment: true,
        _count: { select: { mistakes: true } },
      },
    });
    res.json({ sessions });
  }),
);

speakingRouter.get(
  '/speaking/sessions/:id',
  asyncHandler(async (req, res) => {
    const session = await prisma.speakingSession.findFirst({
      where: { id: getParam(req, 'id'), userId: req.user!.id },
      include: {
        assessment: true,
        mistakes: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!session) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Speaking session not found.');
    }
    res.json({ session });
  }),
);

speakingRouter.get(
  '/mistakes',
  asyncHandler(async (req, res) => {
    const savedForRevision =
      req.query.savedForRevision === 'true'
        ? true
        : req.query.savedForRevision === 'false'
          ? false
          : undefined;
    const isMastered =
      req.query.isMastered === 'true'
        ? true
        : req.query.isMastered === 'false'
          ? false
          : undefined;
    const rawCategory = typeof req.query.category === 'string' ? req.query.category : undefined;
    const category =
      rawCategory && Object.values(MistakeCategory).includes(rawCategory as MistakeCategory)
        ? (rawCategory as MistakeCategory)
        : undefined;

    const mistakes = await prisma.grammarMistake.findMany({
      where: {
        userId: req.user!.id,
        ...(savedForRevision !== undefined ? { savedForRevision } : {}),
        ...(isMastered !== undefined ? { isMastered } : {}),
        ...(category ? { category } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json({ mistakes });
  }),
);

speakingRouter.patch(
  '/mistakes/:id',
  asyncHandler(async (req, res) => {
    const body = PatchMistakeSchema.parse(req.body);
    const id = getParam(req, 'id');
    const existing = await prisma.grammarMistake.findFirst({
      where: { id, userId: req.user!.id },
    });
    if (!existing) {
      throw new AppError(404, 'MISTAKE_NOT_FOUND', 'Grammar mistake not found.');
    }

    const updated = await prisma.grammarMistake.update({
      where: { id },
      data: {
        ...(body.savedForRevision !== undefined ? { savedForRevision: body.savedForRevision } : {}),
        ...(body.isMastered !== undefined ? { isMastered: body.isMastered } : {}),
        ...(body.incrementPractice ? { practiceCount: { increment: 1 } } : {}),
      },
    });

    res.json({ mistake: updated });
  }),
);

speakingRouter.post(
  '/pronunciation/attempt',
  upload.single('audio'),
  asyncHandler(async (req, res) => {
    const body = PronunciationSchema.parse(req.body);
    const userId = req.user!.id;

    const phonetic = await pronunciationProvider.assess({
      audioBuffer: req.file?.buffer,
      contentType: req.file?.mimetype,
      referenceText: body.targetText,
      userId,
    });

    const transcriptMatchScore = body.recognizedText
      ? computeTranscriptSimilarity(body.targetText, body.recognizedText)
      : null;

    const accuracyScore = phonetic.available ? phonetic.pronunciationScore : transcriptMatchScore;
    const evaluationNote = phonetic.available
      ? phonetic.note
      : `Azure Speech phonetic scoring is not configured. ${
          transcriptMatchScore !== null
            ? `Showing transcript word-match similarity (${transcriptMatchScore}%) only — NOT a phoneme/acoustic pronunciation score.`
            : 'Provide recognizedText for a basic transcript match check, or configure Azure Speech for real phonetic scoring.'
        }`;

    const attempt = await prisma.pronunciationAttempt.create({
      data: {
        userId,
        targetText: body.targetText,
        recognizedText: body.recognizedText ?? null,
        attemptType: body.attemptType,
        accuracyScore,
        phoneticAvailable: phonetic.available,
        evaluationNote,
        isDifficult: body.isDifficult ?? (accuracyScore !== null && accuracyScore < 75),
      },
    });

    const rewards = await awardXpAndStreak({
      userId,
      xpAmount: 10,
      minutesPracticed: 1,
      source: 'PRONUNCIATION',
      refId: attempt.id,
      note: `Pronunciation practice: ${body.targetText.slice(0, 40)}`,
    });

    res.status(201).json({
      attempt,
      phonetic,
      scoreType: phonetic.available ? 'azure_phonetic' : 'transcript_match_only',
      rewards,
    });
  }),
);

speakingRouter.get(
  '/pronunciation/history',
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [attempts, difficultWords] = await Promise.all([
      prisma.pronunciationAttempt.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.pronunciationAttempt.findMany({
        where: { userId, isDifficult: true },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);
    res.json({
      attempts,
      difficultWords,
      phoneticConfigured: pronunciationProvider.isConfigured(),
    });
  }),
);
