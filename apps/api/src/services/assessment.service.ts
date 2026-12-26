import { MistakeCategory, type EnglishLevel } from '@prisma/client';

export interface DetectedMistake {
  originalSentence: string;
  correctedSentence: string;
  explanation: string;
  category: MistakeCategory;
  alternativeExpression: string;
  pronunciationHint?: string;
}

export interface SpeechMetricsReport {
  grammarScore: number;
  vocabularyScore: number;
  pronunciationScore: number | null;
  pronunciationStatus: 'PROVIDER_NOT_CONFIGURED' | 'SCORED';
  fluencyScore: number;
  speechPaceWpm: number;
  speechPaceScore: number;
  sentenceStructureScore: number;
  fillerWordCount: number;
  fillerWords: Array<{ word: string; count: number }>;
  hesitationCount: number;
  clarityScore: number;
  overallScore: number;
  estimatedCefr: EnglishLevel;
  explanations: Record<string, string>;
  strengths: string[];
  improvements: string[];
  detectedMistakes: DetectedMistake[];
  wordCount: number;
}

const FILLER_REGEX =
  /\b(um+|uh+|er+m?|ah+|you know|i mean|kind of|sort of|actually|basically|literally|to be honest|like(?=\s*(?:,|um|uh|the|a|it's|we)))\b/gi;

const MISTAKE_RULES: Array<{
  pattern: RegExp;
  replace: (match: string, ...groups: string[]) => string;
  explanation: string;
  category: MistakeCategory;
  alternative: string;
  hint?: string;
}> = [
  {
    pattern: /\bi am working here since ([^.,!?]+)/i,
    replace: (_m, duration: string) => `I have been working here for ${duration.trim()}`,
    explanation: 'Use present perfect continuous ("have been working") with "for" when stating a duration that started in the past and continues now.',
    category: MistakeCategory.TENSE,
    alternative: 'I have been part of this team for the past few years.',
  },
  {
    pattern: /\bi am living here since ([^.,!?]+)/i,
    replace: (_m, duration: string) => `I have been living here for ${duration.trim()}`,
    explanation: 'Use "have been living" with "for" for durations up to the present moment.',
    category: MistakeCategory.TENSE,
    alternative: 'I have lived here for quite a while now.',
  },
  {
    pattern: /\bi am having (\d+|two|three|four|five|many|a lot of) (years?|months?) experience/i,
    replace: (_m, n: string, unit: string) => `I have ${n} ${unit} of experience`,
    explanation: 'Use simple "have" (not "am having") for possession or experience, and add "of" before "experience".',
    category: MistakeCategory.GRAMMAR,
    alternative: 'I bring over three years of hands-on experience.',
  },
  {
    pattern: /\bdiscuss about\b/i,
    replace: () => 'discuss',
    explanation: '"Discuss" is a transitive verb and does not take the preposition "about".',
    category: MistakeCategory.PREPOSITION,
    alternative: 'talk through',
  },
  {
    pattern: /\brevert back\b/i,
    replace: () => 'reply',
    explanation: '"Revert" already means return; adding "back" is redundant. "Reply" or "get back to you" sounds clearer.',
    category: MistakeCategory.VOCABULARY,
    alternative: 'get back to you',
  },
  {
    pattern: /\bmyself ([A-Z][a-z]+)\b/,
    replace: (_m, name: string) => `I am ${name}`,
    explanation: '"Myself" is a reflexive pronoun and should not be used as a subject when introducing yourself.',
    category: MistakeCategory.GRAMMAR,
    alternative: `My name is`,
  },
  {
    pattern: /\bhe don't\b/i,
    replace: () => "he doesn't",
    explanation: 'Third-person singular subjects (he/she/it) require "doesn’t" in the present simple.',
    category: MistakeCategory.SUBJECT_VERB,
    alternative: 'he does not',
  },
  {
    pattern: /\bshe don't\b/i,
    replace: () => "she doesn't",
    explanation: 'Third-person singular subjects (he/she/it) require "doesn’t" in the present simple.',
    category: MistakeCategory.SUBJECT_VERB,
    alternative: 'she does not',
  },
  {
    pattern: /\beveryone have\b/i,
    replace: () => 'everyone has',
    explanation: 'Indefinite pronouns like "everyone", "everybody", and "each" are singular and take "has".',
    category: MistakeCategory.SUBJECT_VERB,
    alternative: 'each person has',
  },
  {
    pattern: /\bpassed out from (college|university|school)\b/i,
    replace: (_m, inst: string) => `graduated from ${inst}`,
    explanation: 'In international English, "passed out" means fainted. Use "graduated from".',
    category: MistakeCategory.VOCABULARY,
    alternative: 'completed my degree at',
  },
  {
    pattern: /\bif i would have known\b/i,
    replace: () => 'if I had known',
    explanation: 'Do not place "would" inside the "if" clause of a third conditional sentence.',
    category: MistakeCategory.TENSE,
    alternative: 'had I known earlier',
  },
  {
    pattern: /\ban university\b/i,
    replace: () => 'a university',
    explanation: '"University" starts with the consonant sound /juː/, so it takes "a" rather than "an".',
    category: MistakeCategory.ARTICLE,
    alternative: 'a local university',
    hint: '/ˌjuː.nɪˈvɜː.sə.ti/ starts with a Y sound',
  },
  {
    pattern: /\ba honest\b/i,
    replace: () => 'an honest',
    explanation: 'The "h" in "honest" is silent, so the word starts with a vowel sound and takes "an".',
    category: MistakeCategory.ARTICLE,
    alternative: 'a candid',
    hint: 'Silent "h": /ˈɒn.ɪst/',
  },
  {
    pattern: /\breturn back\b/i,
    replace: () => 'return',
    explanation: '"Return" already includes the meaning of "back".',
    category: MistakeCategory.VOCABULARY,
    alternative: 'come back',
  },
  {
    pattern: /\brepeat again\b/i,
    replace: () => 'repeat',
    explanation: '"Repeat" already means say again; drop "again".',
    category: MistakeCategory.VOCABULARY,
    alternative: 'say that once more',
  },
  {
    pattern: /\bdidn't knew\b/i,
    replace: () => "didn't know",
    explanation: 'After "didn’t", always use the base form of the verb ("know"), not the past tense ("knew").',
    category: MistakeCategory.TENSE,
    alternative: 'was unaware',
  },
  {
    pattern: /\bmore better\b/i,
    replace: () => 'much better',
    explanation: '"Better" is already a comparative adjective; avoid double comparatives like "more better".',
    category: MistakeCategory.GRAMMAR,
    alternative: 'far stronger',
  },
];

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function scoreToCefr(score: number): EnglishLevel {
  if (score >= 90) return 'C2';
  if (score >= 78) return 'C1';
  if (score >= 65) return 'B2';
  if (score >= 50) return 'B1';
  if (score >= 35) return 'A2';
  return 'A1';
}

export function estimateBandFromScore(score: number): number {
  const raw = 3 + (score / 100) * 6;
  return Math.max(3.0, Math.min(9.0, Math.round(raw * 2) / 2));
}

export function analyzeTranscriptDeterministic(params: {
  transcript: string;
  durationSeconds: number;
  hesitationCount?: number;
  phoneticScore?: number | null;
}): SpeechMetricsReport {
  const clean = params.transcript.trim().replace(/\s+/g, ' ');
  const words = clean.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];
  const wordCount = words.length;
  const durationSec = Math.max(1, params.durationSeconds);

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z]/.test(s));
  const sentenceList = sentences.length > 0 ? sentences : clean ? [clean] : [];

  // Filler detection
  const fillerMap = new Map<string, number>();
  let fillerWordCount = 0;
  for (const match of clean.matchAll(FILLER_REGEX)) {
    const key = match[0].toLowerCase().trim();
    fillerMap.set(key, (fillerMap.get(key) ?? 0) + 1);
    fillerWordCount += 1;
  }
  const fillerWords = Array.from(fillerMap.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);

  const fillerRatio = wordCount > 0 ? fillerWordCount / wordCount : 0;

  // Pace
  const speechPaceWpm = wordCount === 0 ? 0 : Math.round((wordCount / durationSec) * 60);
  const speechPaceScore =
    wordCount === 0
      ? 0
      : speechPaceWpm >= 120 && speechPaceWpm <= 160
        ? 95
        : speechPaceWpm < 120
          ? clamp(95 - (120 - speechPaceWpm) * 1.1)
          : clamp(95 - (speechPaceWpm - 160) * 1.15);

  // Hesitation (ellipses / repeated pauses / caller-supplied)
  const ellipsisMatches = (clean.match(/\.\.\./g) ?? []).length;
  const hesitationCount = Math.max(0, params.hesitationCount ?? ellipsisMatches);

  // Mistake detection
  const detectedMistakes: DetectedMistake[] = [];
  for (const sentence of sentenceList) {
    for (const rule of MISTAKE_RULES) {
      if (rule.pattern.test(sentence)) {
        const corrected = sentence.replace(rule.pattern, rule.replace);
        detectedMistakes.push({
          originalSentence: sentence,
          correctedSentence: corrected,
          explanation: rule.explanation,
          category: rule.category,
          alternativeExpression: rule.alternative,
          pronunciationHint: rule.hint,
        });
      }
    }
  }

  // Vocabulary range
  const lowerContent = words.map((w) => w.toLowerCase()).filter((w) => w.length > 2);
  const uniqueContent = new Set(lowerContent).size;
  const diversity = lowerContent.length === 0 ? 0 : uniqueContent / Math.sqrt(lowerContent.length * 4);
  const longWords = lowerContent.filter((w) => w.length >= 7).length;
  const vocabularyScore =
    wordCount < 5 ? clamp(wordCount * 8) : clamp(45 + diversity * 38 + Math.min(20, longWords * 3));

  // Grammar accuracy
  const repeatedAdj = (clean.match(/\b([a-z]+)\s+\1\b/gi) ?? []).length;
  const lowercaseI = (clean.match(/(?:^|\s)i(?:\s|$)/g) ?? []).length;
  const grammarScore =
    wordCount === 0
      ? 0
      : clamp(92 - detectedMistakes.length * 10 - repeatedAdj * 5 - Math.min(12, lowercaseI * 3));

  // Sentence structure
  const avgLen = sentenceList.length > 0 ? wordCount / sentenceList.length : 0;
  const runOns = sentenceList.filter((s) => s.split(/\s+/).length > 28).length;
  const sentenceStructureScore =
    wordCount === 0
      ? 0
      : clamp(
          (avgLen >= 8 && avgLen <= 22 ? 90 : avgLen < 8 ? 68 + avgLen * 2 : 90 - (avgLen - 22) * 2.5) -
            runOns * 8,
        );

  // Fluency & clarity
  const fluencyScore =
    wordCount === 0
      ? 0
      : clamp(94 - fillerRatio * 340 - hesitationCount * 6 + (sentenceList.length >= 3 ? 4 : 0));
  const clarityScore =
    wordCount === 0
      ? 0
      : clamp(95 - fillerRatio * 300 - runOns * 10 - detectedMistakes.length * 4);

  // Honest pronunciation handling: null when Azure Speech phonetic provider is NOT configured
  const pronunciationScore =
    typeof params.phoneticScore === 'number' ? clamp(params.phoneticScore) : null;
  const pronunciationStatus = pronunciationScore === null ? 'PROVIDER_NOT_CONFIGURED' : 'SCORED';

  const weightedWithoutPron =
    grammarScore * 0.22 +
    vocabularyScore * 0.2 +
    fluencyScore * 0.22 +
    speechPaceScore * 0.12 +
    sentenceStructureScore * 0.12 +
    clarityScore * 0.12;

  const overallScore =
    wordCount === 0
      ? 0
      : pronunciationScore !== null
        ? clamp(weightedWithoutPron * 0.85 + pronunciationScore * 0.15)
        : clamp(weightedWithoutPron);

  const strengths: string[] = [];
  const improvements: string[] = [];

  if (grammarScore >= 82) strengths.push('Strong grammatical accuracy with minimal recurring slips.');
  else improvements.push('Review the flagged grammar patterns below and save tricky rules to your revision list.');

  if (speechPaceWpm >= 120 && speechPaceWpm <= 160) strengths.push(`Comfortable speaking pace (${speechPaceWpm} WPM).`);
  else if (speechPaceWpm > 160) improvements.push(`Slow down slightly (${speechPaceWpm} WPM → target 120–160 WPM) to give listeners breathing room.`);
  else if (wordCount > 0) improvements.push(`Build speaking momentum (${speechPaceWpm} WPM → target 120–160 WPM).`);

  if (fillerWordCount <= 1 && wordCount >= 20) strengths.push('Clean delivery with almost zero filler words.');
  else if (fillerWordCount >= 2) improvements.push(`Detected ${fillerWordCount} filler word(s). Replace "um/uh" with a silent 1-second pause.`);

  if (vocabularyScore >= 75) strengths.push('Good vocabulary range and word variety.');
  else improvements.push('Practice swapping repetitive basic words with precise alternatives from Vocabulary Builder.');

  if (pronunciationScore === null) {
    improvements.push('Connect Azure Speech in apps/api/.env to unlock phoneme-level pronunciation scoring.');
  }

  return {
    grammarScore,
    vocabularyScore,
    pronunciationScore,
    pronunciationStatus,
    fluencyScore,
    speechPaceWpm,
    speechPaceScore,
    sentenceStructureScore,
    fillerWordCount,
    fillerWords,
    hesitationCount,
    clarityScore,
    overallScore,
    estimatedCefr: scoreToCefr(overallScore),
    explanations: {
      grammar:
        detectedMistakes.length === 0
          ? 'No common grammatical errors detected in transcript-level rules.'
          : `Found ${detectedMistakes.length} pattern-based grammar/usage suggestion(s).`,
      vocabulary: `${uniqueContent} unique content words across ${wordCount} total words.`,
      pronunciation:
        pronunciationScore === null
          ? 'Unavailable — true phonetic evaluation requires Azure Speech Pronunciation Assessment credentials.'
          : 'Scored using Azure Speech phoneme-level pronunciation assessment.',
      fluency: `${fillerWordCount} filler word(s) and ${hesitationCount} hesitation pause(s) detected.`,
      speechPace: `${speechPaceWpm} WPM (ideal conversational range: 120–160 WPM).`,
      sentenceStructure: `${sentenceList.length} sentence(s), average ${Math.round(avgLen)} words per sentence.`,
      clarity: `Clarity reflects conciseness, filler density, and sentence length balance.`,
    },
    strengths,
    improvements,
    detectedMistakes,
    wordCount,
  };
}
