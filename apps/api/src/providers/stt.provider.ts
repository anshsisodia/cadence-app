import { env } from '../config/env.js';
import { AppError, IntegrationNotConfiguredError } from '../lib/errors.js';
import { logAiUsage } from '../lib/logger.js';

export interface STTResult {
  transcript: string;
  provider: string;
  model: string;
  durationSeconds?: number;
}

export interface STTProvider {
  isConfigured(): boolean;
  transcribe(params: {
    audioBuffer: Buffer;
    mimeType: string;
    filename: string;
    language?: string;
    userId?: string;
  }): Promise<STTResult>;
}

class OpenAIWhisperProvider implements STTProvider {
  isConfigured(): boolean {
    return Boolean(env.OPENAI_API_KEY.trim());
  }

  async transcribe(params: {
    audioBuffer: Buffer;
    mimeType: string;
    filename: string;
    language?: string;
    userId?: string;
  }): Promise<STTResult> {
    if (!this.isConfigured()) {
      throw new IntegrationNotConfiguredError(
        'OpenAI Whisper Speech-to-Text',
        'OPENAI_API_KEY',
        'Server-side transcription requires OPENAI_API_KEY in apps/api/.env. You can still use your browser’s built-in Web Speech API on supported browsers.',
      );
    }

    const started = Date.now();
    const form = new FormData();
    const blob = new Blob([new Uint8Array(params.audioBuffer)], { type: params.mimeType });
    form.append('file', blob, params.filename || 'recording.webm');
    form.append('model', env.OPENAI_STT_MODEL);
    form.append('response_format', 'verbose_json');
    if (params.language) form.append('language', params.language);

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: form,
    });

    const latencyMs = Date.now() - started;
    if (!response.ok) {
      await logAiUsage({
        userId: params.userId,
        provider: 'openai',
        operation: 'stt',
        model: env.OPENAI_STT_MODEL,
        latencyMs,
        success: false,
        errorCode: `HTTP_${response.status}`,
      });
      throw new AppError(502, 'STT_PROVIDER_ERROR', `Speech transcription failed (HTTP ${response.status}).`);
    }

    const data = (await response.json()) as { text?: string; duration?: number };
    await logAiUsage({
      userId: params.userId,
      provider: 'openai',
      operation: 'stt',
      model: env.OPENAI_STT_MODEL,
      latencyMs,
      success: true,
    });

    return {
      transcript: (data.text ?? '').trim(),
      provider: 'openai-whisper',
      model: env.OPENAI_STT_MODEL,
      durationSeconds: data.duration,
    };
  }
}

export const sttProvider: STTProvider = new OpenAIWhisperProvider();
