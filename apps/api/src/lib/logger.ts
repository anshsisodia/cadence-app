import { prisma } from './prisma.js';

export async function logSystemError(
  source: string,
  message: string,
  statusCode?: number,
  severity: 'WARN' | 'ERROR' | 'CRITICAL' = 'ERROR',
  meta?: Record<string, unknown>,
): Promise<void> {
  const entry = {
    timestamp: new Date().toISOString(),
    severity,
    source,
    statusCode,
    message,
  };
  if (severity === 'WARN') {
    console.warn(JSON.stringify(entry));
  } else {
    console.error(JSON.stringify(entry));
  }

  try {
    await prisma.systemErrorLog.create({
      data: {
        severity,
        source,
        message: message.slice(0, 1000),
        statusCode: statusCode ?? null,
        meta: meta ? JSON.parse(JSON.stringify(meta)) : undefined,
      },
    });
  } catch {
    // Do not throw recursively while logging errors
  }
}

export async function logAiUsage(params: {
  userId?: string;
  provider: string;
  operation: string;
  model?: string;
  tokensUsed?: number;
  latencyMs?: number;
  success: boolean;
  errorCode?: string;
}): Promise<void> {
  try {
    await prisma.aIUsageLog.create({
      data: {
        userId: params.userId ?? null,
        provider: params.provider,
        operation: params.operation,
        model: params.model ?? null,
        tokensUsed: params.tokensUsed ?? 0,
        latencyMs: params.latencyMs ?? 0,
        success: params.success,
        errorCode: params.errorCode ?? null,
      },
    });
  } catch {
    // Swallow telemetry persistence errors
  }
}
