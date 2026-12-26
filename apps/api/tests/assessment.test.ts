import { describe, expect, it } from 'vitest';
import { MistakeCategory } from '@prisma/client';
import {
  analyzeTranscriptDeterministic,
  estimateBandFromScore,
  scoreToCefr,
} from '../src/services/assessment.service.js';

describe('assessment.service deterministic analyzer', () => {
  it('catches "I am working here since three years." and suggests present perfect continuous', () => {
    const report = analyzeTranscriptDeterministic({
      transcript: 'I am working here since three years. Let us discuss about the roadmap.',
      durationSeconds: 10,
    });

    const tenseMistake = report.detectedMistakes.find(
      (m) => m.category === MistakeCategory.TENSE,
    );
    expect(tenseMistake).toBeDefined();
    expect(tenseMistake?.correctedSentence).toContain('have been working here for three years');

    const prepMistake = report.detectedMistakes.find(
      (m) => m.category === MistakeCategory.PREPOSITION,
    );
    expect(prepMistake).toBeDefined();
    expect(prepMistake?.correctedSentence).toContain('discuss the roadmap');
  });

  it('counts filler words and computes WPM accurately', () => {
    const transcript =
      'Um, I think that, uh, basically we should ship the update tomorrow. You know, it actually solves a real problem for our team.';
    const report = analyzeTranscriptDeterministic({
      transcript,
      durationSeconds: 12,
    });

    expect(report.fillerWordCount).toBeGreaterThanOrEqual(4);
    expect(report.fillerWords.map((f) => f.word)).toContain('um');
    expect(report.fillerWords.map((f) => f.word)).toContain('uh');
    expect(report.fillerWords.map((f) => f.word)).toContain('basically');
    expect(report.speechPaceWpm).toBe(Math.round((report.wordCount / 12) * 60));
  });

  it('keeps pronunciationScore strictly null when no phonetic provider score is passed', () => {
    const report = analyzeTranscriptDeterministic({
      transcript: 'Today I led a calm engineering standup and aligned the team around our launch goal.',
      durationSeconds: 7,
    });
    expect(report.pronunciationScore).toBeNull();
    expect(report.pronunciationStatus).toBe('PROVIDER_NOT_CONFIGURED');
    expect(report.explanations.pronunciation.toLowerCase()).toContain('azure');

    const scored = analyzeTranscriptDeterministic({
      transcript: 'Today I led a calm engineering standup and aligned the team around our launch goal.',
      durationSeconds: 7,
      phoneticScore: 84,
    });
    expect(scored.pronunciationScore).toBe(84);
    expect(scored.pronunciationStatus).toBe('SCORED');
  });

  it('maps scores cleanly to CEFR and IELTS practice band estimates', () => {
    expect(scoreToCefr(20)).toBe('A1');
    expect(scoreToCefr(40)).toBe('A2');
    expect(scoreToCefr(55)).toBe('B1');
    expect(scoreToCefr(70)).toBe('B2');
    expect(scoreToCefr(82)).toBe('C1');
    expect(scoreToCefr(95)).toBe('C2');

    expect(estimateBandFromScore(0)).toBe(3.0);
    expect(estimateBandFromScore(50)).toBe(6.0);
    expect(estimateBandFromScore(100)).toBe(9.0);
  });

  it('handles empty transcripts cleanly without NaN', () => {
    const empty = analyzeTranscriptDeterministic({
      transcript: '   ',
      durationSeconds: 0,
    });
    expect(empty.wordCount).toBe(0);
    expect(empty.speechPaceWpm).toBe(0);
    expect(empty.overallScore).toBe(0);
    expect(Number.isFinite(empty.grammarScore)).toBe(true);
    expect(empty.pronunciationScore).toBeNull();
  });
});
