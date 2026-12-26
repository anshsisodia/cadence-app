import { Router } from 'express';
import { z } from 'zod';
import { ContentStatus, Difficulty, IELTSTestPart, SpeakingSessionType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { aiProvider } from '../providers/ai.provider.js';
import { analyzeTranscriptDeterministic, estimateBandFromScore } from '../services/assessment.service.js';
import { awardXpAndStreak } from '../services/gamification.service.js';
import { asyncHandler } from './helpers.js';

export const practiceRouter = Router();

practiceRouter.use('/practice', requireAuth);

const IELTS_PROMPTS = {
  PART_1: [
    {
      id: 'ielts-p1-hometown',
      title: 'Hometown & Daily Life',
      prompts: [
        'Where is your hometown and what do you like most about it?',
        'Has your hometown changed much over the last ten years?',
        'Would you recommend your hometown as a place to live for young professionals?',
      ],
      suggestedSeconds: 90,
    },
    {
      id: 'ielts-p1-work-study',
      title: 'Work, Study & Routine',
      prompts: [
        'Do you currently work or study? What do you enjoy most about it?',
        'What part of your daily routine helps you stay focused?',
        'What skill would you like to learn in the next year?',
      ],
      suggestedSeconds: 90,
    },
  ],
  PART_2: [
    {
      id: 'ielts-p2-project',
      title: 'Describe a Challenging Project You Completed',
      prompts: [
        'What the project was and why it mattered',
        'What obstacles you faced along the way',
        'How you overcame those difficulties',
        'And explain how you felt after completing it',
      ],
      prepSeconds: 60,
      suggestedSeconds: 120,
    },
    {
      id: 'ielts-p2-mentor',
      title: 'Describe a Person Who Inspired You to Learn Something New',
      prompts: [
        'Who this person is and how you know them',
        'What they encouraged you to learn or try',
        'How they supported you',
        'And explain why their influence stayed with you',
      ],
      prepSeconds: 60,
      suggestedSeconds: 120,
    },
  ],
  PART_3: [
    {
      id: 'ielts-p3-technology',
      title: 'Technology & Communication',
      prompts: [
        'How has digital communication changed the way colleagues collaborate?',
        'Do you think instant messaging makes people clearer or more careless writers?',
        'Will face-to-face communication remain important in the future workplace?',
      ],
      suggestedSeconds: 120,
    },
    {
      id: 'ielts-p3-education',
      title: 'Lifelong Learning & Fluency',
      prompts: [
        'Why do some adults find it harder to learn a new language than children?',
        'Should schools emphasize spoken communication more than written exams?',
        'How can employers help staff keep building communication skills?',
      ],
      suggestedSeconds: 120,
    },
  ],
};

const IELTSAttemptSchema = z.object({
  part: z.nativeEnum(IELTSTestPart),
  cueCardTitle: z.string().trim().min(1).max(200),
  cueCardPrompts: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  transcript: z.string().trim().min(1).max(15000),
  durationSeconds: z.coerce.number().min(1).max(1800),
  useAiExaminer: z.boolean().optional().default(false),
});

practiceRouter.get(
  '/practice/roleplays',
  asyncHandler(async (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const rawDiff = typeof req.query.difficulty === 'string' ? req.query.difficulty : '';
    const difficulty = Object.values(Difficulty).includes(rawDiff as Difficulty)
      ? (rawDiff as Difficulty)
      : undefined;

    const scenarios = await prisma.roleplayScenario.findMany({
      where: {
        status: ContentStatus.PUBLISHED,
        ...(category ? { category } : {}),
        ...(difficulty ? { difficulty } : {}),
      },
      orderBy: [{ category: 'asc' }, { difficulty: 'asc' }, { title: 'asc' }],
    });

    res.json({ scenarios });
  }),
);

practiceRouter.get('/practice/ielts/prompts', (_req, res) => {
  res.json({
    prompts: IELTS_PROMPTS,
    disclaimer:
      'Cadence provides practice band estimates for coaching only. These are NOT official IELTS scores.',
  });
});

practiceRouter.post(
  '/practice/ielts/attempt',
  asyncHandler(async (req, res) => {
    const body = IELTSAttemptSchema.parse(req.body);
    const userId = req.user!.id;

    const report = analyzeTranscriptDeterministic({
      transcript: body.transcript,
      durationSeconds: body.durationSeconds,
    });

    let fluencyBand = estimateBandFromScore(report.fluencyScore);
    let lexicalBand = estimateBandFromScore(report.vocabularyScore);
    let grammarBand = estimateBandFromScore(report.grammarScore);
    // Honest null when Azure Speech phonetic scoring is not configured
    const pronunciationBand: number | null =
      report.pronunciationScore !== null ? estimateBandFromScore(report.pronunciationScore) : null;

    let feedbackSummary = `Estimated practice band based on transcript fluency, vocabulary, and grammar (NOT an official IELTS score). ${report.strengths[0] ?? ''}`.trim();
    let grammarFeedback = report.explanations.grammar;
    let fluencyFeedback = report.explanations.fluency;
    let vocabularyFeedback = report.explanations.vocabulary;
    let aiEvaluated = false;

    if (body.useAiExaminer && aiProvider.isConfigured()) {
      const completion = await aiProvider.complete({
        userId,
        operation: 'ielts_eval',
        jsonMode: true,
        temperature: 0.25,
        maxTokens: 600,
        messages: [
          {
            role: 'system',
            content:
              'You are an experienced IELTS Speaking practice coach. Return JSON with keys: "fluencyBand" (number 3-9 step 0.5), "lexicalBand" (number 3-9 step 0.5), "grammarBand" (number 3-9 step 0.5), "feedbackSummary" (string), "grammarFeedback" (string), "fluencyFeedback" (string), "vocabularyFeedback" (string). Do NOT score pronunciation—it is unavailable from text alone.',
          },
          {
            role: 'user',
            content: `Part: ${body.part}\nPrompt: ${body.cueCardTitle}\nTranscript (${body.durationSeconds}s): ${body.transcript}`,
          },
        ],
      });

      try {
        const parsed = JSON.parse(completion.content) as Record<string, unknown>;
        const snapBand = (val: unknown, fallback: number) =>
          typeof val === 'number' && Number.isFinite(val)
            ? Math.max(3, Math.min(9, Math.round(val * 2) / 2))
            : fallback;
        fluencyBand = snapBand(parsed.fluencyBand, fluencyBand);
        lexicalBand = snapBand(parsed.lexicalBand, lexicalBand);
        grammarBand = snapBand(parsed.grammarBand, grammarBand);
        if (typeof parsed.feedbackSummary === 'string') feedbackSummary = parsed.feedbackSummary;
        if (typeof parsed.grammarFeedback === 'string') grammarFeedback = parsed.grammarFeedback;
        if (typeof parsed.fluencyFeedback === 'string') fluencyFeedback = parsed.fluencyFeedback;
        if (typeof parsed.vocabularyFeedback === 'string') vocabularyFeedback = parsed.vocabularyFeedback;
        aiEvaluated = true;
      } catch {
        feedbackSummary = completion.content;
        aiEvaluated = true;
      }
    }

    const availableBands = [fluencyBand, lexicalBand, grammarBand];
    if (pronunciationBand !== null) availableBands.push(pronunciationBand);
    const estimatedBand =
      Math.round((availableBands.reduce((a, b) => a + b, 0) / availableBands.length) * 2) / 2;

    const pronunciationNote =
      pronunciationBand === null
        ? 'Pronunciation band is omitted (null) because true phonetic assessment requires Azure Speech credentials. Estimated band averages fluency, lexical resource, and grammar only.'
        : 'Pronunciation band scored using Azure Speech phonetic assessment.';

    const attempt = await prisma.iELTSAttempt.create({
      data: {
        userId,
        part: body.part,
        cueCardTitle: body.cueCardTitle,
        cueCardPrompts: body.cueCardPrompts,
        transcript: body.transcript,
        durationSeconds: Math.round(body.durationSeconds),
        estimatedBand,
        fluencyBand,
        lexicalBand,
        grammarBand,
        pronunciationBand,
        feedbackSummary,
        grammarFeedback,
        fluencyFeedback,
        vocabularyFeedback,
        pronunciationNote,
        aiEvaluated,
      },
    });

    const sessionType =
      body.part === IELTSTestPart.PART_1
        ? SpeakingSessionType.IELTS_PART1
        : body.part === IELTSTestPart.PART_2
          ? SpeakingSessionType.IELTS_PART2
          : body.part === IELTSTestPart.PART_3
            ? SpeakingSessionType.IELTS_PART3
            : SpeakingSessionType.IELTS_MOCK;

    await prisma.speakingSession.create({
      data: {
        userId,
        sessionType,
        topic: `IELTS ${body.part.replace('_', ' ')}: ${body.cueCardTitle}`,
        promptText: body.cueCardPrompts.join(' | ') || body.cueCardTitle,
        transcript: body.transcript,
        durationSeconds: Math.round(body.durationSeconds),
        wordCount: report.wordCount,
      },
    });

    const rewards = await awardXpAndStreak({
      userId,
      xpAmount: 35,
      minutesPracticed: Math.max(1, Math.round(body.durationSeconds / 60)),
      source: 'IELTS',
      refId: attempt.id,
      note: `Completed IELTS ${body.part.replace('_', ' ')} practice`,
    });

    res.status(201).json({
      attempt,
      report,
      disclaimer:
        'Estimated practice band only — NOT an official IELTS score.',
      rewards,
    });
  }),
);

practiceRouter.get(
  '/practice/ielts/history',
  asyncHandler(async (req, res) => {
    const attempts = await prisma.iELTSAttempt.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({
      attempts,
      disclaimer:
        'All bands shown are practice estimates, NOT official IELTS scores.',
    });
  }),
);
