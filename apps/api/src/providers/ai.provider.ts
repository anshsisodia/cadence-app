import { env } from '../config/env.js';
import { AppError, IntegrationNotConfiguredError } from '../lib/errors.js';
import { logAiUsage } from '../lib/logger.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionResult {
  content: string;
  model: string;
  tokensUsed: number;
  latencyMs: number;
}

export interface AIProvider {
  isConfigured(): boolean;
  complete(params: {
    messages: ChatMessage[];
    userId?: string;
    operation: string;
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
  }): Promise<ChatCompletionResult>;
}

class OpenAIProvider implements AIProvider {
  isConfigured(): boolean {
    return Boolean(env.OPENAI_API_KEY.trim());
  }

  async complete(params: {
    messages: ChatMessage[];
    userId?: string;
    operation: string;
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
  }): Promise<ChatCompletionResult> {
    if (!this.isConfigured()) {
      throw new IntegrationNotConfiguredError(
        'OpenAI AI Tutor',
        'OPENAI_API_KEY',
        'OpenAI API key is not configured. Live AI tutor replies, summaries, and IELTS examiner evaluations require OPENAI_API_KEY in apps/api/.env.',
      );
    }

    const started = Date.now();
    const model = env.OPENAI_CHAT_MODEL;
    const baseUrl = env.OPENAI_BASE_URL.replace(/\/+$/, '');

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: params.messages,
          temperature: params.temperature ?? 0.6,
          max_tokens: params.maxTokens ?? 700,
          ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
      });

      const latencyMs = Date.now() - started;

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        await logAiUsage({
          userId: params.userId,
          provider: 'openai',
          operation: params.operation,
          model,
          latencyMs,
          success: false,
          errorCode: `HTTP_${response.status}`,
        });
        console.error(
          `[openai:${params.operation}] HTTP ${response.status}:`,
          errBody.slice(0, 300),
        );
        throw new AppError(
          502,
          'AI_PROVIDER_ERROR',
          `OpenAI returned HTTP ${response.status}. Check your API key, quota, or model configuration.`,
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { total_tokens?: number };
      };

      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new AppError(502, 'AI_EMPTY_RESPONSE', 'OpenAI returned an empty response.');
      }

      const tokensUsed = data.usage?.total_tokens ?? 0;
      await logAiUsage({
        userId: params.userId,
        provider: 'openai',
        operation: params.operation,
        model,
        tokensUsed,
        latencyMs,
        success: true,
      });

      return { content, model, tokensUsed, latencyMs };
    } catch (err) {
      if (err instanceof AppError) throw err;
      const latencyMs = Date.now() - started;
      await logAiUsage({
        userId: params.userId,
        provider: 'openai',
        operation: params.operation,
        model,
        latencyMs,
        success: false,
        errorCode: 'NETWORK_ERROR',
      });
      throw new AppError(502, 'AI_NETWORK_ERROR', 'Unable to reach OpenAI right now. Please try again.');
    }
  }
}

export const aiProvider: AIProvider = new OpenAIProvider();
