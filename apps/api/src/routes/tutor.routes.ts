import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ConversationMode, Difficulty, MessageRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError, PlanLimitError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { aiProvider, type ChatMessage } from '../providers/ai.provider.js';
import { sttProvider } from '../providers/stt.provider.js';
import { ttsProvider } from '../providers/tts.provider.js';
import { PLAN_PRICING } from '../providers/payment.provider.js';
import { asyncHandler, getOrCreateSubscription, getParam, isEffectivePremium } from './helpers.js';

export const tutorRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'tutor-ai' });

tutorRouter.use('/tutor', requireAuth);

const CreateConversationSchema = z.object({
  title: z.string().trim().min(1).max(160),
  topic: z.string().trim().min(1).max(160),
  mode: z.nativeEnum(ConversationMode).default(ConversationMode.TEXT),
  difficulty: z.nativeEnum(Difficulty).default(Difficulty.INTERMEDIATE),
  roleplayScenarioId: z.string().trim().min(1).optional(),
});

const SendMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

const TtsSchema = z.object({
  text: z.string().trim().min(1).max(4096),
  voice: z.string().trim().min(1).max(40).optional(),
  speed: z.number().min(0.7).max(1.3).optional(),
});

tutorRouter.get(
  '/tutor/conversations',
  asyncHandler(async (req, res) => {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.user!.id },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        roleplayScenario: {
          select: { id: true, title: true, category: true, difficulty: true },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    res.json({ conversations });
  }),
);

tutorRouter.post(
  '/tutor/conversations',
  asyncHandler(async (req, res) => {
    const body = CreateConversationSchema.parse(req.body);
    const userId = req.user!.id;

    let scenario = null;
    if (body.roleplayScenarioId) {
      scenario = await prisma.roleplayScenario.findUnique({
        where: { id: body.roleplayScenarioId },
      });
      if (!scenario) {
        throw new AppError(404, 'SCENARIO_NOT_FOUND', 'Roleplay scenario not found.');
      }
      if (scenario.isPremium) {
        const sub = await getOrCreateSubscription(userId);
        if (!isEffectivePremium(sub)) {
          throw new PlanLimitError('This roleplay scenario requires a Cadence Premium subscription.');
        }
      }
    }

    const conversation = await prisma.conversation.create({
      data: {
        userId,
        title: body.title,
        topic: body.topic,
        mode: scenario ? ConversationMode.ROLEPLAY : body.mode,
        difficulty: scenario ? scenario.difficulty : body.difficulty,
        roleplayScenarioId: scenario?.id ?? null,
        messageCount: scenario ? 1 : 0,
        ...(scenario
          ? {
              messages: {
                create: {
                  role: MessageRole.ASSISTANT,
                  content: scenario.openingPrompt,
                },
              },
            }
          : {}),
      },
      include: {
        roleplayScenario: true,
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });

    res.status(201).json({ conversation });
  }),
);

tutorRouter.get(
  '/tutor/conversations/:id',
  asyncHandler(async (req, res) => {
    const conversation = await prisma.conversation.findFirst({
      where: { id: getParam(req, 'id'), userId: req.user!.id },
      include: {
        roleplayScenario: true,
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    res.json({ conversation });
  }),
);

tutorRouter.post(
  '/tutor/conversations/:id/messages',
  aiLimiter,
  asyncHandler(async (req, res) => {
    const body = SendMessageSchema.parse(req.body);
    const userId = req.user!.id;
    const convId = getParam(req, 'id');

    const conversation = await prisma.conversation.findFirst({
      where: { id: convId, userId },
      include: {
        roleplayScenario: true,
        messages: { orderBy: { createdAt: 'asc' }, take: 30 },
      },
    });
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }

    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const sub = await getOrCreateSubscription(userId, profile?.timezone);
    const limit = isEffectivePremium(sub)
      ? PLAN_PRICING.PREMIUM.dailyAiMessages
      : PLAN_PRICING.FREE.dailyAiMessages;

    if (sub.dailyAiMessagesUsed >= limit) {
      throw new PlanLimitError(
        `Daily AI message limit reached (${limit} messages on ${sub.planTier}). Upgrade to Premium for higher daily limits.`,
        { used: sub.dailyAiMessagesUsed, limit, planTier: sub.planTier },
      );
    }

    // Store the user message FIRST so it is preserved even if OPENAI_API_KEY is unset (503)
    const userMessage = await prisma.conversationMessage.create({
      data: {
        conversationId: convId,
        role: MessageRole.USER,
        content: body.content,
      },
    });

    await prisma.conversation.update({
      where: { id: convId },
      data: { messageCount: { increment: 1 } },
    });

    const systemPromptParts = [
      'You are Cadence, a warm, patient, encouraging English speaking coach.',
      `The learner's CEFR level is approximately ${profile?.currentLevel ?? 'B1'}.`,
      `Conversation topic: ${conversation.topic}. Difficulty: ${conversation.difficulty}.`,
      'Keep replies natural, concise (2–4 sentences), and conversational so the learner does most of the talking.',
      'Do NOT interrupt the flow to nitpick every single sentence. Respond naturally first, ask one curious follow-up question, and offer at most ONE gentle phrasing upgrade in a brief "Tip:" line only when there is a meaningful error.',
    ];
    if (conversation.roleplayScenario) {
      systemPromptParts.push(
        `ROLEPLAY MODE: You are playing "${conversation.roleplayScenario.aiRole}". The learner is "${conversation.roleplayScenario.userRole}". ${conversation.roleplayScenario.systemGuidance}`,
      );
    }

    const historyMessages: ChatMessage[] = [
      { role: 'system', content: systemPromptParts.join('\n') },
      ...conversation.messages.map((m) => ({
        role:
          m.role === MessageRole.USER
            ? ('user' as const)
            : m.role === MessageRole.ASSISTANT
              ? ('assistant' as const)
              : ('system' as const),
        content: m.content,
      })),
      { role: 'user', content: body.content },
    ];

    // Throws IntegrationNotConfiguredError (503) honestly if OPENAI_API_KEY is unset
    const completion = await aiProvider.complete({
      messages: historyMessages,
      userId,
      operation: 'chat',
      temperature: 0.65,
      maxTokens: 450,
    });

    const assistantMessage = await prisma.conversationMessage.create({
      data: {
        conversationId: convId,
        role: MessageRole.ASSISTANT,
        content: completion.content,
        tokenCount: completion.tokensUsed,
      },
    });

    await prisma.$transaction([
      prisma.conversation.update({
        where: { id: convId },
        data: { messageCount: { increment: 1 } },
      }),
      prisma.subscription.update({
        where: { id: sub.id },
        data: { dailyAiMessagesUsed: { increment: 1 } },
      }),
    ]);

    res.status(201).json({
      userMessage,
      assistantMessage,
      usage: {
        used: sub.dailyAiMessagesUsed + 1,
        limit,
        planTier: sub.planTier,
      },
    });
  }),
);

tutorRouter.post(
  '/tutor/conversations/:id/summary',
  aiLimiter,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const convId = getParam(req, 'id');

    const conversation = await prisma.conversation.findFirst({
      where: { id: convId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    if (conversation.messages.length === 0) {
      throw new AppError(400, 'EMPTY_CONVERSATION', 'Add at least one message before requesting a summary.');
    }

    const transcript = conversation.messages
      .map((m) => `${m.role}: ${m.content}`)
      .join('\n');

    const completion = await aiProvider.complete({
      userId,
      operation: 'feedback',
      jsonMode: true,
      temperature: 0.3,
      maxTokens: 650,
      messages: [
        {
          role: 'system',
          content:
            'You are Cadence, an expert English coach. Return a JSON object with keys: "summary" (2-3 sentences), "strengths" (string[]), "improvements" (string[]), "suggestedPhrases" (Array<{ original: string, improved: string, reason: string }>), and "nextPracticePrompt" (string). Do NOT invent phonetic pronunciation scores.',
        },
        {
          role: 'user',
          content: `Summarize and coach the USER's English from this conversation:\n\n${transcript}`,
        },
      ],
    });

    let feedbackJson: Record<string, unknown>;
    try {
      feedbackJson = JSON.parse(completion.content) as Record<string, unknown>;
    } catch {
      feedbackJson = { summary: completion.content };
    }

    const summaryText =
      typeof feedbackJson.summary === 'string' ? feedbackJson.summary : completion.content;

    const updated = await prisma.conversation.update({
      where: { id: convId },
      data: {
        summary: summaryText,
        feedbackJson: JSON.parse(JSON.stringify(feedbackJson)),
        endedAt: new Date(),
      },
    });

    res.json({ conversation: updated, feedback: feedbackJson });
  }),
);

tutorRouter.post(
  '/tutor/stt',
  aiLimiter,
  upload.single('audio'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(400, 'AUDIO_REQUIRED', 'Please attach an audio file in the "audio" field.');
    }
    const language = typeof req.body?.language === 'string' ? req.body.language : undefined;
    const result = await sttProvider.transcribe({
      audioBuffer: req.file.buffer,
      mimeType: req.file.mimetype || 'audio/webm',
      filename: req.file.originalname || 'recording.webm',
      language,
      userId: req.user!.id,
    });
    res.json(result);
  }),
);

tutorRouter.post(
  '/tutor/tts',
  aiLimiter,
  asyncHandler(async (req, res) => {
    const body = TtsSchema.parse(req.body);
    const result = await ttsProvider.synthesize({
      text: body.text,
      voice: body.voice,
      speed: body.speed,
      userId: req.user!.id,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.audioBuffer);
  }),
);
