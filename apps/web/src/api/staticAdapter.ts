import { ApiError, type RequestOptions } from './client';
import {
  STATIC_ACHIEVEMENTS,
  STATIC_COURSES,
  STATIC_IELTS_PROMPTS,
  STATIC_ROLEPLAYS,
  STATIC_VOCAB,
  buildStaticRoadmap,
} from './staticData';

const STORE_KEY = 'cadence_static_db_v1';

interface StaticState {
  currentUserId: string | null;
  users: Record<string, any>;
  lessonProgress: Record<string, any>;
  conversations: any[];
  messages: Record<string, any[]>;
  sessions: any[];
  mistakes: any[];
  savedWords: Record<string, any>;
  pronAttempts: any[];
  ieltsAttempts: any[];
  xpTx: any[];
  roadmap: any;
  notifications: any[];
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function defaultState(): StaticState {
  const learner = {
    id: 'user-learner',
    email: 'learner@cadence.local',
    role: 'USER',
    authProvider: 'EMAIL',
    emailVerified: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    profile: {
      fullName: 'Aarav Sharma',
      nativeLanguage: 'Hindi',
      timezone: 'Asia/Kolkata',
      preferredAccent: 'INDIAN',
      currentLevel: 'B1',
      dailyTargetMinutes: 15,
      difficulties: ['Fluency under pressure', 'Tenses & prepositions', 'Filler words'],
      careerGoal: 'Lead engineering interviews and present clearly in global meetings',
      personalGoal: 'Speak English naturally without translating in my head',
      reminderEnabled: true,
      reminderTime: '20:00',
      micPermissionGranted: false,
      onboardingCompleted: true,
      onboardingStep: 11,
      totalSpeakingMinutes: 42,
      totalXp: 240,
      currentStreak: 3,
      longestStreak: 5,
      themePreference: 'light',
    },
    goals: [
      { id: 'g1', code: 'fluency', label: 'Speaking Fluency', priority: 1 },
      { id: 'g2', code: 'interviews', label: 'Job Interviews', priority: 2 },
    ],
    subscription: {
      planTier: 'FREE',
      status: 'ACTIVE',
      paymentProvider: 'NONE',
      dailyAiMessagesUsed: 0,
      dailyVoiceMinutesUsed: 0,
    },
  };

  const admin = {
    id: 'user-admin',
    email: 'admin@cadence.local',
    role: 'ADMIN',
    authProvider: 'EMAIL',
    emailVerified: true,
    isActive: true,
    createdAt: new Date().toISOString(),
    profile: {
      ...learner.profile,
      fullName: 'Cadence Admin',
      currentLevel: 'C2',
      totalSpeakingMinutes: 0,
      totalXp: 0,
      currentStreak: 0,
      longestStreak: 0,
    },
    goals: [],
    subscription: {
      planTier: 'FREE',
      status: 'ACTIVE',
      paymentProvider: 'NONE',
      dailyAiMessagesUsed: 0,
      dailyVoiceMinutesUsed: 0,
    },
  };

  return {
    currentUserId: null,
    users: {
      [learner.id]: learner,
      [admin.id]: admin,
    },
    lessonProgress: {},
    conversations: [],
    messages: {},
    sessions: [],
    mistakes: [],
    savedWords: {},
    pronAttempts: [],
    ieltsAttempts: [],
    xpTx: [
      { id: 'tx-seed', amount: 30, source: 'LESSON', note: 'Starter preview XP', createdAt: new Date().toISOString() },
    ],
    roadmap: buildStaticRoadmap('B1', 15, 'Confident Everyday Speaking'),
    notifications: [
      {
        id: 'n1',
        type: 'SYSTEM',
        title: 'GitHub Pages Static Preview',
        body: 'Everything runs locally in your browser (₹0 backend). Connect Neon + Render for cloud sync.',
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

function loadDb(): StaticState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) {
      const seeded = defaultState();
      localStorage.setItem(STORE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return JSON.parse(raw) as StaticState;
  } catch {
    return defaultState();
  }
}

function saveDb(db: StaticState): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota issues
  }
}

const FILLER_RE = /\b(um+|uh+|er+m?|ah+|you know|i mean|kind of|sort of|actually|basically|literally|to be honest)\b/gi;
const MISTAKE_RULES: Array<{ re: RegExp; fix: (m: string, g1: string) => string; exp: string; cat: string; alt: string }> = [
  { re: /\bi am working here since ([^.,!?]+)/i, fix: (_m, d) => `I have been working here for ${d.trim()}`, exp: 'Use present perfect continuous ("have been working") with "for" for ongoing durations.', cat: 'TENSE', alt: 'I have been part of this team for a few years.' },
  { re: /\bi am living here since ([^.,!?]+)/i, fix: (_m, d) => `I have been living here for ${d.trim()}`, exp: 'Use "have been living" + "for" for durations up to now.', cat: 'TENSE', alt: 'I have lived here for quite a while.' },
  { re: /\bdiscuss about\b/i, fix: () => 'discuss', exp: '"Discuss" does not take "about".', cat: 'PREPOSITION', alt: 'talk through' },
  { re: /\brevert back\b/i, fix: () => 'reply', exp: '"Revert" already means return; drop "back".', cat: 'VOCABULARY', alt: 'get back to you' },
  { re: /\bmyself ([A-Z][a-z]+)\b/, fix: (_m, n) => `I am ${n}`, exp: 'Avoid "myself" as a subject when introducing yourself.', cat: 'GRAMMAR', alt: 'My name is' },
  { re: /\beveryone have\b/i, fix: () => 'everyone has', exp: '"Everyone" is singular and takes "has".', cat: 'SUBJECT_VERB', alt: 'each person has' },
  { re: /\ban university\b/i, fix: () => 'a university', exp: '"University" starts with the consonant /j/ sound.', cat: 'ARTICLE', alt: 'a local university' },
  { re: /\ba honest\b/i, fix: () => 'an honest', exp: 'The "h" in "honest" is silent, so use "an".', cat: 'ARTICLE', alt: 'a candid' },
  { re: /\bmore better\b/i, fix: () => 'much better', exp: 'Avoid double comparatives like "more better".', cat: 'GRAMMAR', alt: 'far stronger' },
];

function analyzeLocal(transcript: string, durationSec: number) {
  const clean = transcript.trim().replace(/\s+/g, ' ');
  const words = clean.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];
  const wordCount = words.length;
  const dur = Math.max(1, durationSec || Math.max(5, Math.round((wordCount / 135) * 60)));
  const fillerMap = new Map<string, number>();
  let fillerWordCount = 0;
  for (const m of clean.matchAll(FILLER_RE)) {
    const k = m[0].toLowerCase();
    fillerMap.set(k, (fillerMap.get(k) ?? 0) + 1);
    fillerWordCount += 1;
  }
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const mistakes: any[] = [];
  for (const s of sentences.length ? sentences : clean ? [clean] : []) {
    for (const r of MISTAKE_RULES) {
      if (r.re.test(s)) {
        mistakes.push({
          id: `m-${Date.now()}-${mistakes.length}`,
          originalSentence: s,
          correctedSentence: s.replace(r.re, r.fix),
          explanation: r.exp,
          category: r.cat,
          alternativeExpression: r.alt,
          savedForRevision: true,
          isMastered: false,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
  const wpm = wordCount === 0 ? 0 : Math.round((wordCount / dur) * 60);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const paceScore = wordCount === 0 ? 0 : wpm >= 120 && wpm <= 160 ? 95 : clamp(95 - Math.abs(140 - wpm) * 0.9);
  const fillerRatio = wordCount > 0 ? fillerWordCount / wordCount : 0;
  const grammarScore = wordCount === 0 ? 0 : clamp(92 - mistakes.length * 10);
  const unique = new Set(words.map((w) => w.toLowerCase())).size;
  const vocabScore = wordCount < 5 ? clamp(wordCount * 10) : clamp(52 + (unique / wordCount) * 42);
  const fluencyScore = wordCount === 0 ? 0 : clamp(94 - fillerRatio * 340);
  const clarityScore = wordCount === 0 ? 0 : clamp(94 - fillerRatio * 300 - mistakes.length * 4);
  const structureScore = wordCount === 0 ? 0 : clamp(86 - (wordCount > 120 ? 0 : 8));
  const overall = clamp(grammarScore * 0.22 + vocabScore * 0.2 + fluencyScore * 0.22 + paceScore * 0.12 + structureScore * 0.12 + clarityScore * 0.12);
  const cefr = overall >= 90 ? 'C2' : overall >= 78 ? 'C1' : overall >= 65 ? 'B2' : overall >= 50 ? 'B1' : overall >= 35 ? 'A2' : 'A1';
  const band = Math.max(3, Math.min(9, Math.round((3 + (overall / 100) * 6) * 2) / 2));

  return {
    wordCount,
    durationSeconds: dur,
    band,
    assessment: {
      grammarScore,
      vocabularyScore: vocabScore,
      pronunciationScore: null,
      pronunciationStatus: 'PROVIDER_NOT_CONFIGURED',
      fluencyScore,
      speechPaceWpm: wpm,
      speechPaceScore: paceScore,
      sentenceStructureScore: structureScore,
      fillerWordCount,
      fillerWordsJson: Array.from(fillerMap.entries()).map(([word, count]) => ({ word, count })),
      hesitationCount: (clean.match(/\.\.\./g) ?? []).length,
      clarityScore,
      overallScore: overall,
      estimatedCefr: cefr,
      explanationsJson: {
        grammar: mistakes.length ? `Found ${mistakes.length} pattern-based correction(s).` : 'No common grammar slips detected.',
        vocabulary: `${unique} unique words across ${wordCount} total words.`,
        pronunciation: 'Unavailable — true phonetic evaluation requires Azure Speech credentials.',
        fluency: `${fillerWordCount} filler word(s) detected.`,
        speechPace: `${wpm} WPM (ideal range: 120–160 WPM).`,
      },
      strengths: [
        grammarScore >= 80 ? 'Clean grammatical accuracy.' : 'Keep practicing core sentence structures.',
        fillerWordCount <= 1 ? 'Low filler word usage.' : 'Pause silently instead of using filler words.',
      ],
      improvements: [
        ...(mistakes.length ? ['Review flagged grammar mistakes in your Revision List.'] : []),
        'Connect Azure Speech in backend mode to unlock phonetic pronunciation scoring.',
      ],
    },
    mistakes,
  };
}

function getIntegrations() {
  return {
    freeAccessMode: true,
    openaiChat: { configured: false, model: 'gemini-2.5-flash / gpt-4o-mini', envVar: 'OPENAI_API_KEY (+ OPENAI_BASE_URL for free Gemini)' },
    openaiStt: { configured: false, model: 'whisper-1', envVar: 'OPENAI_API_KEY' },
    openaiTts: { configured: false, model: 'gpt-4o-mini-tts', envVar: 'OPENAI_API_KEY' },
    azurePronunciation: { configured: false, envVar: 'AZURE_SPEECH_KEY + AZURE_SPEECH_REGION', note: 'True phonetic scoring requires Azure Speech.' },
    pronunciation: { configured: false, envVar: 'AZURE_SPEECH_KEY + AZURE_SPEECH_REGION' },
    googleAuth: { configured: false, envVar: 'GOOGLE_CLIENT_ID' },
    payments: { configured: false, provider: 'none', envVar: 'FREE_ACCESS_MODE=true (100% Free)' },
    storage: { provider: 'local', configured: true },
    email: { configured: false, envVar: 'SMTP_HOST' },
  };
}

export async function staticRequest<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body } = options;
  const cleanPath = path.split('?')[0];
  const db = loadDb();
  const activeUser = (db.currentUserId && db.users[db.currentUserId]) || db.users['user-learner'];

  if (cleanPath === '/integrations/status' || cleanPath === '/health') {
    return { status: 'ok', mode: 'static-preview', ...getIntegrations(), integrations: getIntegrations() } as T;
  }

  /* ---- AUTH ---- */
  if (cleanPath === '/auth/login' && method === 'POST') {
    const b = (body ?? {}) as { email?: string };
    const email = (b.email ?? '').trim().toLowerCase();
    const found = Object.values(db.users).find((u: any) => u.email.toLowerCase() === email) ?? db.users['user-learner'];
    db.currentUserId = found.id;
    saveDb(db);
    return { accessToken: `static-${found.id}`, refreshToken: `static-ref-${found.id}`, user: found } as T;
  }
  if (cleanPath === '/auth/register' && method === 'POST') {
    const b = (body ?? {}) as { email?: string; fullName?: string };
    const id = `user-${Date.now()}`;
    const user = {
      ...db.users['user-learner'],
      id,
      email: (b.email ?? `learner${Date.now()}@cadence.local`).toLowerCase(),
      role: 'USER',
      profile: {
        ...db.users['user-learner'].profile,
        fullName: b.fullName?.trim() || 'New Learner',
        onboardingCompleted: false,
        onboardingStep: 1,
        totalSpeakingMinutes: 0,
        totalXp: 0,
        currentStreak: 0,
        longestStreak: 0,
      },
    };
    db.users[id] = user;
    db.currentUserId = id;
    saveDb(db);
    return { accessToken: `static-${id}`, refreshToken: `static-ref-${id}`, user } as T;
  }
  if (cleanPath === '/auth/google') {
    throw new ApiError(503, 'INTEGRATION_NOT_CONFIGURED', 'Google Sign-In requires backend OAuth credentials (GOOGLE_CLIENT_ID). Use email login in this static GitHub Pages preview.', { provider: 'Google Sign-In', requiredEnv: 'GOOGLE_CLIENT_ID', setupGuide: 'docs/AI_INTEGRATION_SETUP.md' });
  }
  if (cleanPath === '/auth/forgot-password' || cleanPath === '/auth/reset-password') {
    return { message: 'Static preview: sign in with any email or use the demo account below.' } as T;
  }
  if (cleanPath === '/auth/logout') {
    db.currentUserId = null;
    saveDb(db);
    return { ok: true } as T;
  }
  if (cleanPath === '/auth/me') {
    if (!db.currentUserId) throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in.');
    return { user: activeUser, integrations: getIntegrations() } as T;
  }
  if (cleanPath === '/auth/profile' && method === 'PATCH') {
    activeUser.profile = { ...activeUser.profile, ...(body as Record<string, unknown>) };
    saveDb(db);
    return { user: activeUser, profile: activeUser.profile } as T;
  }

  /* ---- ONBOARDING ---- */
  if (cleanPath === '/onboarding/step' && method === 'POST') {
    const b = (body ?? {}) as Record<string, any>;
    activeUser.profile = { ...activeUser.profile, ...b, onboardingStep: b.step ?? activeUser.profile.onboardingStep };
    saveDb(db);
    return { profile: activeUser.profile } as T;
  }
  if (cleanPath === '/onboarding/assessment' && method === 'POST') {
    const b = (body ?? {}) as { transcript?: string; durationSeconds?: number };
    const result = analyzeLocal(b.transcript ?? '', b.durationSeconds ?? 20);
    activeUser.profile.currentLevel = result.assessment.estimatedCefr;
    saveDb(db);
    return { assessment: result.assessment, mistakes: result.mistakes } as T;
  }
  if (cleanPath === '/onboarding/complete' && method === 'POST') {
    activeUser.profile.onboardingCompleted = true;
    db.roadmap = buildStaticRoadmap(activeUser.profile.currentLevel, activeUser.profile.dailyTargetMinutes, activeUser.profile.careerGoal ?? 'Confident Everyday Speaking');
    saveDb(db);
    return { profile: activeUser.profile, learningPlan: db.roadmap } as T;
  }

  /* ---- DASHBOARD ---- */
  if (cleanPath === '/dashboard') {
    const scored = db.sessions.filter((s) => s.assessment);
    const avg = (k: string) =>
      scored.length ? Math.round(scored.reduce((a, s) => a + (s.assessment[k] ?? 0), 0) / scored.length) : null;
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({
      date: todayStr(),
      label,
      minutes: i === 6 ? Math.min(20, activeUser.profile.totalSpeakingMinutes) : Math.max(0, (i % 3) * 5),
    }));
    return {
      profile: activeUser.profile,
      dailyGoal: {
        targetMinutes: activeUser.profile.dailyTargetMinutes,
        completedMinutes: Math.min(activeUser.profile.dailyTargetMinutes, db.sessions.reduce((a, s) => a + Math.round((s.durationSeconds ?? 0) / 60), 0)),
        xpToday: db.xpTx.reduce((a, t) => a + (t.amount ?? 0), 0),
        progressPct: scored.length ? 45 : 0,
      },
      scores: {
        fluency: avg('fluencyScore'),
        grammar: avg('grammarScore'),
        vocabulary: avg('vocabularyScore'),
        pronunciation: null,
        overall: avg('overallScore'),
        sessionsCount: db.sessions.length,
      },
      weeklyProgress: days,
      recommendedLesson: STATIC_COURSES[0].lessons[0],
      recommendedRoleplay: STATIC_ROLEPLAYS[0],
      latestConversation: db.conversations[0] ?? null,
      recentSessions: db.sessions.slice(0, 5),
      activeRoadmap: db.roadmap,
      unreadNotificationsCount: db.notifications.filter((n) => !n.readAt).length,
      pendingMistakesCount: db.mistakes.filter((m) => !m.isMastered).length,
    } as T;
  }

  /* ---- AI TUTOR (100% HONEST — NO FAKE AI) ---- */
  if (cleanPath === '/tutor/conversations' && method === 'GET') {
    return { conversations: db.conversations } as T;
  }
  if (cleanPath === '/tutor/conversations' && method === 'POST') {
    const b = (body ?? {}) as any;
    const conv = {
      id: `conv-${Date.now()}`,
      title: b.title || 'Quick Chat',
      topic: b.topic || 'Everyday English',
      mode: b.mode || 'TEXT',
      difficulty: b.difficulty || 'INTERMEDIATE',
      roleplayScenarioId: b.roleplayScenarioId ?? null,
      messageCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.conversations.unshift(conv);
    db.messages[conv.id] = [];
    if (b.roleplayScenarioId) {
      const sc = STATIC_ROLEPLAYS.find((r) => r.id === b.roleplayScenarioId);
      if (sc) {
        db.messages[conv.id].push({
          id: `msg-${Date.now()}`,
          role: 'ASSISTANT',
          content: sc.openingPrompt,
          createdAt: new Date().toISOString(),
        });
        conv.messageCount = 1;
      }
    }
    saveDb(db);
    return { conversation: conv, messages: db.messages[conv.id] } as T;
  }
  const convMatch = cleanPath.match(/^\/tutor\/conversations\/([^/]+)(\/(messages|summary))?$/);
  if (convMatch) {
    const [, convId, , sub] = convMatch;
    const conv = db.conversations.find((c) => c.id === convId);
    if (!sub && method === 'GET') {
      if (!conv) throw new ApiError(404, 'NOT_FOUND', 'Conversation not found.');
      return { conversation: { ...conv, messages: db.messages[convId] ?? [] }, messages: db.messages[convId] ?? [] } as T;
    }
    if (sub === 'messages' && method === 'POST') {
      const b = (body ?? {}) as { content?: string };
      db.messages[convId] = db.messages[convId] ?? [];
      db.messages[convId].push({ id: `u-${Date.now()}`, role: 'USER', content: b.content ?? '', createdAt: new Date().toISOString() });
      if (conv) conv.messageCount = db.messages[convId].length;
      saveDb(db);
      throw new ApiError(
        503,
        'INTEGRATION_NOT_CONFIGURED',
        'Live AI Tutor replies require a backend server connected to a free Gemini AI Studio or OpenAI key. This GitHub Pages build does not fabricate AI responses — try the Voice Call Studio tab for real browser speech analysis!',
        { provider: 'OpenAI / Free Gemini API', requiredEnv: 'OPENAI_API_KEY (+ OPENAI_BASE_URL)', setupGuide: 'docs/AI_INTEGRATION_SETUP.md' },
      );
    }
    if (sub === 'summary') {
      throw new ApiError(
        503,
        'INTEGRATION_NOT_CONFIGURED',
        'AI conversation summaries require a backend LLM API key. No fake summary was generated.',
        { provider: 'OpenAI / Free Gemini API', requiredEnv: 'OPENAI_API_KEY', setupGuide: 'docs/AI_INTEGRATION_SETUP.md' },
      );
    }
  }
  if (cleanPath === '/tutor/stt' || cleanPath === '/tutor/tts') {
    throw new ApiError(503, 'INTEGRATION_NOT_CONFIGURED', 'Server Whisper/TTS requires the backend API. Use your browser’s built-in Web Speech API instead.', { provider: 'OpenAI Speech', requiredEnv: 'OPENAI_API_KEY', setupGuide: 'docs/AI_INTEGRATION_SETUP.md' });
  }

  /* ---- SPEAKING / MISTAKES / PRONUNCIATION ---- */
  if (cleanPath === '/speaking/analyze' && method === 'POST') {
    const b = (body ?? {}) as { transcript?: string; durationSeconds?: number; topic?: string; sessionType?: string };
    const result = analyzeLocal(b.transcript ?? '', b.durationSeconds ?? 15);
    const session = {
      id: `sess-${Date.now()}`,
      topic: b.topic || 'Speaking Practice',
      sessionType: b.sessionType || 'FREE_PRACTICE',
      transcript: b.transcript ?? '',
      durationSeconds: result.durationSeconds,
      wordCount: result.wordCount,
      createdAt: new Date().toISOString(),
      assessment: result.assessment,
      mistakes: result.mistakes,
    };
    db.sessions.unshift(session);
    db.mistakes.unshift(...result.mistakes);
    activeUser.profile.totalXp += 35;
    activeUser.profile.totalSpeakingMinutes += Math.max(1, Math.round(result.durationSeconds / 60));
    db.xpTx.unshift({ id: `tx-${Date.now()}`, amount: 35, source: 'VOICE_CALL', note: session.topic, createdAt: new Date().toISOString() });
    saveDb(db);
    return { session, assessment: result.assessment, mistakes: result.mistakes, rewards: { xp: 35 } } as T;
  }
  if (cleanPath === '/speaking/sessions') {
    return { sessions: db.sessions } as T;
  }
  if (cleanPath === '/mistakes' && method === 'GET') {
    return { mistakes: db.mistakes } as T;
  }
  const mistakeMatch = cleanPath.match(/^\/mistakes\/([^/]+)$/);
  if (mistakeMatch && method === 'PATCH') {
    const m = db.mistakes.find((x) => x.id === mistakeMatch[1]);
    if (m) Object.assign(m, body);
    saveDb(db);
    return { mistake: m } as T;
  }
  if (cleanPath === '/pronunciation/attempt' && method === 'POST') {
    const b = (body ?? {}) as { targetText?: string; recognizedText?: string; attemptType?: string };
    const target = (b.targetText ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean);
    const rec = new Set((b.recognizedText ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean));
    const hits = target.filter((w) => rec.has(w)).length;
    const sim = target.length && rec.size ? Math.round((hits / target.length) * 100) : null;
    const attempt = {
      id: `pr-${Date.now()}`,
      targetText: b.targetText ?? '',
      recognizedText: b.recognizedText ?? '',
      attemptType: b.attemptType ?? 'WORD',
      accuracyScore: sim,
      phoneticAvailable: false,
      evaluationNote: 'Transcript match only (Azure Speech required for true phoneme scoring).',
      isDifficult: sim !== null && sim < 75,
      createdAt: new Date().toISOString(),
    };
    db.pronAttempts.unshift(attempt);
    saveDb(db);
    return { attempt, ...attempt } as T;
  }
  if (cleanPath === '/pronunciation/history') {
    return { attempts: db.pronAttempts } as T;
  }

  /* ---- LEARN / GRAMMAR / VOCAB / ROADMAP ---- */
  if (cleanPath === '/learn/courses') {
    const courses = STATIC_COURSES.map((c) => ({
      ...c,
      lessons: c.lessons.map((l) => ({
        ...l,
        progress: db.lessonProgress[l.id] ?? null,
      })),
    }));
    return { courses } as T;
  }
  const lessonMatch = cleanPath.match(/^\/learn\/lessons\/([^/]+)(\/submit)?$/);
  if (lessonMatch) {
    const [, lessonId, submit] = lessonMatch;
    const allLessons: any[] = STATIC_COURSES.flatMap((c) => c.lessons as any[]);
    const lesson = allLessons.find((l) => l.id === lessonId);
    if (!lesson) throw new ApiError(404, 'NOT_FOUND', 'Lesson not found.');
    if (!submit) return { lesson, progress: db.lessonProgress[lessonId] ?? null } as T;

    const b = (body ?? {}) as { answers?: Record<string, string> };
    const answers = b.answers ?? {};
    let correct = 0;
    const results = lesson.exercises.map((ex: any) => {
      const userAns = (answers[ex.id] ?? '').trim().toLowerCase();
      const ok = userAns === ex.answer.trim().toLowerCase();
      if (ok) correct += 1;
      return { id: ex.id, correct: ok, correctAnswer: ex.answer, explanation: ex.explanation };
    });
    const score = Math.round((correct / Math.max(1, lesson.exercises.length)) * 100);
    db.lessonProgress[lessonId] = { status: 'COMPLETED', score, bestScore: Math.max(score, db.lessonProgress[lessonId]?.bestScore ?? 0), completedAt: new Date().toISOString() };
    activeUser.profile.totalXp += lesson.xpReward;
    db.xpTx.unshift({ id: `tx-${Date.now()}`, amount: lesson.xpReward, source: 'LESSON', note: lesson.title, createdAt: new Date().toISOString() });
    saveDb(db);
    return { score, correctCount: correct, totalCount: lesson.exercises.length, results, xpEarned: lesson.xpReward } as T;
  }
  if (cleanPath === '/learn/vocabulary') {
    return {
      words: STATIC_VOCAB.map((w) => ({ ...w, isSaved: Boolean(db.savedWords[w.id]) })),
      dailyWord: STATIC_VOCAB[0],
    } as T;
  }
  if (cleanPath === '/learn/vocabulary/saved') {
    return { savedWords: Object.values(db.savedWords) } as T;
  }
  const vocabSaveMatch = cleanPath.match(/^\/learn\/vocabulary\/([^/]+)\/save$/);
  if (vocabSaveMatch) {
    const id = vocabSaveMatch[1];
    if (method === 'DELETE') {
      delete db.savedWords[id];
      saveDb(db);
      return { ok: true } as T;
    }
    const word = STATIC_VOCAB.find((w) => w.id === id);
    if (word) {
      db.savedWords[id] = {
        id: `sw-${id}`,
        vocabularyId: id,
        vocabulary: word,
        masteryLevel: 0,
        easeFactor: 2.5,
        intervalDays: 1,
        reviewCount: 0,
        nextReviewAt: new Date().toISOString(),
      };
      saveDb(db);
    }
    return { savedWord: db.savedWords[id] } as T;
  }
  const vocabReviewMatch = cleanPath.match(/^\/learn\/vocabulary\/([^/]+)\/review$/);
  if (vocabReviewMatch && method === 'POST') {
    const id = vocabReviewMatch[1];
    const sw = db.savedWords[id];
    const q = ((body ?? {}) as { quality?: number }).quality ?? 3;
    if (sw) {
      sw.masteryLevel = q < 3 ? 0 : Math.min(5, sw.masteryLevel + 1);
      sw.intervalDays = q < 3 ? 1 : sw.masteryLevel === 1 ? 1 : sw.masteryLevel === 2 ? 6 : Math.round(sw.intervalDays * sw.easeFactor);
      sw.reviewCount += 1;
      sw.nextReviewAt = new Date(Date.now() + sw.intervalDays * 86400_000).toISOString();
      activeUser.profile.totalXp += q >= 3 ? 8 : 3;
      saveDb(db);
    }
    return { savedWord: sw } as T;
  }
  if (cleanPath === '/learn/roadmap') {
    return { learningPlan: db.roadmap } as T;
  }
  if (cleanPath === '/learn/roadmap/regenerate' && method === 'POST') {
    db.roadmap = buildStaticRoadmap(activeUser.profile.currentLevel, activeUser.profile.dailyTargetMinutes, activeUser.profile.careerGoal ?? 'Confident Everyday Speaking');
    saveDb(db);
    return { learningPlan: db.roadmap } as T;
  }

  /* ---- PRACTICE / ROLEPLAYS / IELTS ---- */
  if (cleanPath === '/practice/roleplays') {
    return { scenarios: STATIC_ROLEPLAYS, roleplays: STATIC_ROLEPLAYS } as T;
  }
  if (cleanPath === '/practice/ielts/prompts') {
    return { prompts: STATIC_IELTS_PROMPTS } as T;
  }
  if (cleanPath === '/practice/ielts/attempt' && method === 'POST') {
    const b = (body ?? {}) as { part?: string; cueCardTitle?: string; transcript?: string; durationSeconds?: number };
    const result = analyzeLocal(b.transcript ?? '', b.durationSeconds ?? 45);
    const attempt = {
      id: `ielts-${Date.now()}`,
      part: b.part ?? 'PART_2',
      cueCardTitle: b.cueCardTitle ?? 'Cue Card Practice',
      transcript: b.transcript ?? '',
      durationSeconds: result.durationSeconds,
      estimatedBand: result.band,
      fluencyBand: Math.max(3, Math.min(9, Math.round((3 + (result.assessment.fluencyScore / 100) * 6) * 2) / 2)),
      lexicalBand: Math.max(3, Math.min(9, Math.round((3 + (result.assessment.vocabularyScore / 100) * 6) * 2) / 2)),
      grammarBand: Math.max(3, Math.min(9, Math.round((3 + (result.assessment.grammarScore / 100) * 6) * 2) / 2)),
      pronunciationBand: null,
      feedbackSummary: 'Estimate only — NOT an official IELTS result. Based on local transcript metrics.',
      grammarFeedback: result.assessment.explanationsJson.grammar,
      fluencyFeedback: result.assessment.explanationsJson.fluency,
      vocabularyFeedback: result.assessment.explanationsJson.vocabulary,
      pronunciationNote: 'Phonetic grading requires Azure Speech credentials.',
      aiEvaluated: false,
      createdAt: new Date().toISOString(),
    };
    db.ieltsAttempts.unshift(attempt);
    activeUser.profile.totalXp += 45;
    saveDb(db);
    return { attempt, disclaimer: 'Estimate only — NOT an official IELTS result.' } as T;
  }
  if (cleanPath === '/practice/ielts/history') {
    return { attempts: db.ieltsAttempts } as T;
  }

  /* ---- PROGRESS & NOTIFICATIONS ---- */
  if (cleanPath === '/progress/analytics') {
    const cats = new Map<string, number>();
    for (const m of db.mistakes) cats.set(m.category, (cats.get(m.category) ?? 0) + 1);
    return {
      speakingTime: { daily: Math.min(15, activeUser.profile.totalSpeakingMinutes), weekly: activeUser.profile.totalSpeakingMinutes, monthly: activeUser.profile.totalSpeakingMinutes },
      trend: db.sessions.slice(0, 8).reverse().map((s) => ({
        date: s.createdAt,
        fluency: s.assessment?.fluencyScore ?? 0,
        grammar: s.assessment?.grammarScore ?? 0,
        vocabulary: s.assessment?.vocabularyScore ?? 0,
        pronunciation: null,
      })),
      mistakeBreakdown: Array.from(cats.entries()).map(([category, count]) => ({ category, count })),
    } as T;
  }
  if (cleanPath === '/progress/gamification') {
    return {
      xp: activeUser.profile.totalXp,
      currentStreak: activeUser.profile.currentStreak,
      longestStreak: activeUser.profile.longestStreak,
      dailyChallenges: [
        { id: 'dc1', title: 'Complete 1 speaking session', progress: Math.min(1, db.sessions.length), target: 1, completed: db.sessions.length >= 1, xpReward: 20 },
        { id: 'dc2', title: `Practice ${activeUser.profile.dailyTargetMinutes} minutes today`, progress: Math.min(activeUser.profile.dailyTargetMinutes, db.sessions.length * 3), target: activeUser.profile.dailyTargetMinutes, completed: false, xpReward: 25 },
        { id: 'dc3', title: 'Review 3 saved flashcards', progress: Math.min(3, Object.values(db.savedWords).filter((w: any) => w.reviewCount > 0).length), target: 3, completed: false, xpReward: 15 },
      ],
      achievements: STATIC_ACHIEVEMENTS.map((a) => ({
        ...a,
        unlocked: (a.code === 'first-session' && db.sessions.length >= 1) || (a.code === 'streak-3' && activeUser.profile.currentStreak >= 3),
      })),
      xpTransactions: db.xpTx,
    } as T;
  }
  if (cleanPath === '/notifications') return { notifications: db.notifications } as T;
  const notifMatch = cleanPath.match(/^\/notifications\/([^/]+)\/read$/);
  if (notifMatch) {
    const n = db.notifications.find((x) => x.id === notifMatch[1]);
    if (n) n.readAt = new Date().toISOString();
    saveDb(db);
    return { ok: true } as T;
  }

  /* ---- BILLING (100% FREE) ---- */
  if (cleanPath === '/billing/plans') {
    return { freeAccessMode: true, plans: [], paymentConfigured: false } as T;
  }
  if (cleanPath === '/billing/subscription') {
    return { freeAccessMode: true, subscription: activeUser.subscription, payments: [], paymentConfigured: false } as T;
  }
  if (cleanPath === '/billing/checkout') {
    throw new ApiError(400, 'FREE_ACCESS_MODE', 'All Cadence features are 100% free — no payment or subscription is required.');
  }

  /* ---- ADMIN ---- */
  if (cleanPath === '/admin/overview') {
    return {
      totals: {
        users: Object.keys(db.users).length,
        totalCourses: STATIC_COURSES.length,
        sessions: db.sessions.length,
        errorCount: 0,
      },
      revenueByCurrency: [],
    } as T;
  }
  if (cleanPath === '/admin/users') return { users: Object.values(db.users) } as T;
  if (cleanPath === '/admin/courses') return { courses: STATIC_COURSES } as T;
  if (cleanPath === '/admin/vocabulary') return { words: STATIC_VOCAB } as T;
  if (cleanPath === '/admin/roleplays') return { scenarios: STATIC_ROLEPLAYS } as T;
  if (cleanPath === '/admin/subscriptions') {
    return { subscriptions: Object.values(db.users).map((u: any) => ({ id: u.id, user: { email: u.email }, planTier: 'FREE', status: 'ACTIVE', paymentProvider: 'NONE' })) } as T;
  }
  if (cleanPath === '/admin/ai-usage') return { logs: [] } as T;
  if (cleanPath === '/admin/errors') return { errors: [] } as T;

  return {} as T;
}
