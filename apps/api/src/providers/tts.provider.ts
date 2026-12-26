import { env } from '../config/env.js';
import { AppError, IntegrationNotConfiguredError } from '../lib/errors.js';
import { logAiUsage } from '../lib/logger.js';

export interface TTSResult {
  audioBuffer: Buffer;
  contentType: string;
  provider: string;
  model: string;
}

export interface TTSProvider {
  isConfigured(): boolean;
  synthesize(params: {
    text: string;
    voice?: string;
    speed?: number;
    userId?: string;
  }): Promise<TTSResult>;
}

class OpenAITTSProvider implements TTSProvider {
  isConfigured(): boolean {
    return Boolean(env.OPENAI_API_KEY.trim());
  }

  async synthesize(params: {
    text: string;
    voice?: string;
    speed?: number;
    userId?: string;
  }): Promise<TTSResult> {
    if (!this.isConfigured()) {
      throw new IntegrationNotConfiguredError(
        'OpenAI Text-to-Speech',
        'OPENAI_API_KEY',
        'Neural voice synthesis requires OPENAI_API_KEY in apps/api/.env. Browser speech synthesis can be used client-side where supported.',
      );
    }

    const started = Date.now();
    const response = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.OPENAI_TTS_MODEL,
        voice: params.voice ?? env.OPENAI_TTS_VOICE,
        input: params.text.slice(0, 4096),
        speed: Math.max(0.7, Math.min(1.3, params.speed ?? 1.0)),
        response_format: 'mp3',
      }),
    });

    const latencyMs = Date.now() - started;
    if (!response.ok) {
      await logAiUsage({
        userId: params.userId,
        provider: 'openai',
        operation: 'tts',
        model: env.OPENAI_TTS_MODEL,
        latencyMs,
        success: false,
        errorCode: `HTTP_${response.status}`,
      });
      throw new AppError(502, 'TTS_PROVIDER_ERROR', `Voice synthesis failed (HTTP ${response.status}).`);
    }

    const audioBuffer = Buffer.from(await response.arrayBuffer());
    await logAiUsage({
      userId: params.userId,
      provider: 'openai',
      operation: 'tts',
      model: env.OPENAI_TTS_MODEL,
      latencyMs,
      success: true,
    });

    return {
      audioBuffer,
      contentType: 'audio/mpeg',
      provider: 'openai-tts',
      model: env.OPENAI_TTS_MODEL,
    };
  }
}

export const ttsProvider: TTSProvider = new OpenAITTSProvider();
