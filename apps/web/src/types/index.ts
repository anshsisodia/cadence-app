export type NavPage =
  | 'home'
  | 'tutor'
  | 'learn'
  | 'practice'
  | 'progress'
  | 'profile'
  | 'admin';

export type UserRole = 'USER' | 'ADMIN';
export type EnglishLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type EnglishAccent = 'US' | 'UK' | 'INDIAN' | 'AUSTRALIAN' | 'CANADIAN' | 'NEUTRAL';
export type Difficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type ConversationMode = 'TEXT' | 'VOICE_CALL' | 'ROLEPLAY' | 'IELTS' | 'ONBOARDING';
export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type PlanTier = 'FREE' | 'PREMIUM';
export type BillingInterval = 'MONTHLY' | 'ANNUAL';

export interface IntegrationStatusItem {
  configured: boolean;
  provider?: string;
  requiredEnv?: string;
  note?: string;
  setupGuide?: string;
}

export interface IntegrationsStatus {
  openai?: IntegrationStatusItem;
  stt?: IntegrationStatusItem;
  tts?: IntegrationStatusItem;
  pronunciation?: IntegrationStatusItem;
  googleAuth?: IntegrationStatusItem;
  payments?: IntegrationStatusItem;
  stripe?: IntegrationStatusItem;
  razorpay?: IntegrationStatusItem;
  storage?: IntegrationStatusItem;
  email?: IntegrationStatusItem;
  [key: string]: IntegrationStatusItem | undefined;
}

export interface UserProfile {
  id?: string;
  userId?: string;
  fullName: string;
  avatarUrl?: string | null;
  nativeLanguage: string;
  timezone: string;
  preferredAccent: EnglishAccent;
  currentLevel: EnglishLevel;
  dailyTargetMinutes: number;
  difficulties: string[];
  careerGoal?: string | null;
  personalGoal?: string | null;
  reminderEnabled: boolean;
  reminderTime: string;
  micPermissionGranted: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  totalSpeakingMinutes: number;
  totalXp: number;
  currentStreak: number;
  longestStreak: number;
  themePreference: string;
}

export interface User {
  id: string;
  email: string;
  role: UserRole;
  authProvider?: 'EMAIL' | 'GOOGLE';
  emailVerified?: boolean;
  isActive?: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
  profile: UserProfile;
  goals?: Array<{ id: string; code: string; label: string; priority: number }>;
  subscription?: SubscriptionInfo | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface IntegrationErrorDetails {
  provider?: string;
  requiredEnv?: string;
  setupGuide?: string;
  [key: string]: unknown;
}

export interface SpeechAssessment {
  id?: string;
  grammarScore: number;
  vocabularyScore: number;
  pronunciationScore: number | null;
  pronunciationStatus?: string;
  fluencyScore: number;
  speechPaceWpm: number;
  speechPaceScore: number;
  sentenceStructureScore: number;
  fillerWordCount: number;
  fillerWordsJson?: Record<string, number> | Array<{ word: string; count: number }>;
  hesitationCount: number;
  clarityScore: number;
  overallScore: number;
  estimatedCefr: string;
  explanationsJson?: Record<string, string>;
  strengths: string[];
  improvements: string[];
  providerUsed?: string;
  createdAt?: string;
}

export interface SpeakingSession {
  id: string;
  conversationId?: string | null;
  sessionType: string;
  topic: string;
  promptText?: string | null;
  transcript: string;
  sttProvider?: string;
  durationSeconds: number;
  wordCount: number;
  createdAt: string;
  assessment?: SpeechAssessment | null;
  mistakes?: GrammarMistake[];
}

export interface GrammarMistake {
  id: string;
  speakingSessionId?: string | null;
  originalSentence: string;
  correctedSentence: string;
  explanation: string;
  category: string;
  alternativeExpression?: string | null;
  pronunciationHint?: string | null;
  savedForRevision: boolean;
  isMastered: boolean;
  practiceCount: number;
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  conversationId?: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  audioUrl?: string | null;
  transcriptMeta?: {
    tip?: string;
    correction?: string;
    [key: string]: unknown;
  } | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  topic: string;
  mode: ConversationMode;
  difficulty: Difficulty;
  roleplayScenarioId?: string | null;
  summary?: string | null;
  feedbackJson?: Record<string, unknown> | null;
  messageCount: number;
  durationSeconds: number;
  endedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  messages?: ConversationMessage[];
}

export interface LessonExample {
  correct: string;
  incorrect?: string;
  note: string;
}

export interface LessonExercise {
  id: string;
  type: 'MCQ' | 'FILL_BLANK' | 'REORDER' | string;
  question: string;
  options?: string[];
  answer?: string;
  explanation?: string;
}

export interface LessonSummary {
  id: string;
  courseId: string;
  slug: string;
  title: string;
  description: string;
  grammarCategory?: string | null;
  difficulty: Difficulty;
  orderIndex: number;
  estimatedMinutes: number;
  xpReward: number;
  status: ContentStatus;
  isPremium: boolean;
  completed?: boolean;
  score?: number;
  bestScore?: number;
  progress?: {
    status: string;
    score: number;
    bestScore: number;
    attempts: number;
    completedAt?: string | null;
  } | null;
}

export interface LessonDetail extends LessonSummary {
  explanation: string;
  examples: LessonExample[];
  exercises: LessonExercise[];
  course?: { id: string; title: string; category: string; level: EnglishLevel };
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  level: EnglishLevel;
  estimatedHours: number;
  orderIndex: number;
  status: ContentStatus;
  isPremium: boolean;
  lessons: LessonSummary[];
}

export interface VocabularyWord {
  id: string;
  word: string;
  phoneticIpa?: string | null;
  partOfSpeech: string;
  meaning: string;
  example: string;
  synonyms: string[];
  antonyms: string[];
  difficulty: Difficulty;
  category: string;
  isDailyWord: boolean;
  dailyDate?: string | null;
  status?: ContentStatus;
  isSaved?: boolean;
  saved?: boolean;
}

export interface SavedWord {
  id: string;
  vocabularyId: string;
  masteryLevel: number;
  easeFactor: number;
  intervalDays: number;
  reviewCount: number;
  nextReviewAt: string;
  lastReviewedAt?: string | null;
  vocabulary: VocabularyWord;
}

export interface PronunciationAttempt {
  id: string;
  targetText: string;
  recognizedText?: string | null;
  attemptType: string;
  accuracyScore: number | null;
  phoneticAvailable: boolean;
  evaluationNote: string;
  isDifficult: boolean;
  createdAt: string;
}

export interface RoleplayScenario {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  difficulty: Difficulty;
  aiRole: string;
  userRole: string;
  openingPrompt: string;
  objectives: string[];
  status?: ContentStatus;
  isPremium?: boolean;
}

export interface IELTSPrompt {
  id: string;
  part: 'PART_1' | 'PART_2' | 'PART_3' | 'FULL_MOCK';
  topic: string;
  promptText: string;
  cueCardPoints?: string[];
  prepSeconds?: number;
  speakSeconds?: number;
  followUps?: string[];
}

export interface IELTSAttempt {
  id: string;
  part: 'PART_1' | 'PART_2' | 'PART_3' | 'FULL_MOCK';
  promptText: string;
  transcript: string;
  estimatedBand: number;
  fluencyBand: number;
  lexicalBand: number;
  grammarBand: number;
  pronunciationBand: number | null;
  feedbackSummary: string;
  improvementTips: string[];
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface BillingPlan {
  id: string;
  tier: PlanTier;
  interval?: BillingInterval;
  name: string;
  description: string;
  priceUsd?: number;
  priceInr?: number;
  monthlyUsd?: number;
  monthlyInr?: number;
  annualUsd?: number;
  annualInr?: number;
  features: string[];
  limits?: Record<string, number | boolean | string>;
}

export interface SubscriptionInfo {
  id?: string;
  planTier: PlanTier;
  billingInterval?: BillingInterval | null;
  status: string;
  provider?: string;
  currency?: string;
  amountCents?: number;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  usage?: {
    aiMessagesToday?: number;
    aiMessagesLimit?: number | null;
    voiceMinutesToday?: number;
    voiceMinutesLimit?: number | null;
    ieltsAttemptsThisWeek?: number;
    ieltsLimit?: number | null;
    [key: string]: number | null | undefined;
  };
}
