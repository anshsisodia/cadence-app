import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { logAiUsage } from '../lib/logger.js';

export interface PhoneticAssessmentResult {
  available: boolean;
  provider: string;
  accuracyScore: number | null;
  fluencyScore: number | null;
  completenessScore: number | null;
  pronunciationScore: number | null;
  wordScores?: Array<{ word: string; accuracyScore: number; errorType: string }>;
  note: string;
}

/**
 * Azure Cognitive Services Speech Pronunciation Assessment adapter.
 * HONESTY GUARANTEE: Never fabricates phonetic scores when Azure credentials
 * are not configured—explicitly returns `available: false` and null scores.
 */
class AzurePronunciationProvider {
  isConfigured(): boolean {
    return Boolean(env.AZURE_SPEECH_KEY.trim() && env.AZURE_SPEECH_REGION.trim());
  }

  async assess(params: {
    audioBuffer?: Buffer;
    contentType?: string;
    referenceText: string;
    userId?: string;
  }): Promise<PhoneticAssessmentResult> {
    if (!this.isConfigured()) {
      return {
        available: false,
        provider: 'none',
        accuracyScore: null,
        fluencyScore: null,
        completenessScore: null,
        pronunciationScore: null,
        note:
          'True phoneme-level pronunciation assessment is unavailable because AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are not configured. No phonetic score has been fabricated.',
      };
    }

    if (!params.audioBuffer || params.audioBuffer.length === 0) {
      throw new AppError(400, 'AUDIO_REQUIRED', 'WAV audio input is required for phonetic pronunciation scoring.');
    }

    const started = Date.now();
    const assessmentConfig = Buffer.from(
      JSON.stringify({
        ReferenceText: params.referenceText,
        GradingSystem: 'HundredMark',
        Granularity: 'Phoneme',
        Dimension: 'Comprehensive',
      }),
    ).toString('base64');

    const endpoint = `https://${env.AZURE_SPEECH_REGION}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
        'Content-Type': params.contentType ?? 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Pronunciation-Assessment': assessmentConfig,
        Accept: 'application/json',
      },
      body: new Uint8Array(params.audioBuffer),
    });

    const latencyMs = Date.now() - started;
    if (!response.ok) {
      await logAiUsage({
        userId: params.userId,
        provider: 'azure',
        operation: 'pronunciation',
        latencyMs,
        success: false,
        errorCode: `HTTP_${response.status}`,
      });
      throw new AppError(502, 'PRONUNCIATION_PROVIDER_ERROR', `Azure Speech returned HTTP ${response.status}.`);
    }

    const data = (await response.json()) as {
      NBest?: Array<{
        PronunciationAssessment?: {
          AccuracyScore: number;
          FluencyScore: number;
          CompletenessScore: number;
          PronScore: number;
        };
        Words?: Array<{
          Word: string;
          PronunciationAssessment?: { AccuracyScore: number; ErrorType: string };
        }>;
      }>;
    };

    const best = data.NBest?.[0];
    const pa = best?.PronunciationAssessment;
    await logAiUsage({
      userId: params.userId,
      provider: 'azure',
      operation: 'pronunciation',
      latencyMs,
      success: Boolean(pa),
    });

    if (!pa) {
      return {
        available: true,
        provider: 'azure-speech',
        accuracyScore: null,
        fluencyScore: null,
        completenessScore: null,
        pronunciationScore: null,
        note: 'Audio was too quiet or unclear for Azure phonetic analysis. Please record again closer to the mic.',
      };
    }

    return {
      available: true,
      provider: 'azure-speech',
      accuracyScore: Math.round(pa.AccuracyScore),
      fluencyScore: Math.round(pa.FluencyScore),
      completenessScore: Math.round(pa.CompletenessScore),
      pronunciationScore: Math.round(pa.PronScore),
      wordScores: best?.Words?.map((w) => ({
        word: w.Word,
        accuracyScore: Math.round(w.PronunciationAssessment?.AccuracyScore ?? 0),
        errorType: w.PronunciationAssessment?.ErrorType ?? 'None',
      })),
      note: 'Scored via Azure Speech Pronunciation Assessment.',
    };
  }
}

export const pronunciationProvider = new AzurePronunciationProvider();
