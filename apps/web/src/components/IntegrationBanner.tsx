import { AlertTriangle, FileText } from 'lucide-react';
import { ApiError } from '../api/client';

interface IntegrationBannerProps {
  provider?: string;
  requiredEnv?: string;
  message?: string;
  setupGuide?: string;
  error?: unknown;
  compact?: boolean;
}

export function IntegrationBanner({
  provider,
  requiredEnv,
  message,
  setupGuide = 'docs/AI_INTEGRATION_SETUP.md',
  error,
  compact = false,
}: IntegrationBannerProps) {
  let resolvedProvider = provider;
  let resolvedEnv = requiredEnv;
  let resolvedGuide = setupGuide;
  let resolvedMsg = message;

  if (error instanceof ApiError) {
    const details = (error.details ?? {}) as Record<string, unknown>;
    resolvedProvider = resolvedProvider ?? (typeof details.provider === 'string' ? details.provider : 'External Service');
    resolvedEnv = resolvedEnv ?? (typeof details.requiredEnv === 'string' ? details.requiredEnv : undefined);
    resolvedGuide = typeof details.setupGuide === 'string' ? details.setupGuide : resolvedGuide;
    resolvedMsg = resolvedMsg ?? error.message;
  }

  return (
    <div
      role="status"
      className={`rounded-xl border border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-100 p-1.5 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300 shrink-0 mt-0.5">
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold">
            {resolvedProvider ? `${resolvedProvider} not configured` : 'External integration not configured'}
          </p>
          <p className="text-xs leading-relaxed opacity-90">
            {resolvedMsg ??
              'This feature requires a live provider API key on the server. Cadence never fakes AI replies, phonetic scores, or payments.'}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] font-medium opacity-90">
            {resolvedEnv && (
              <span>
                Required env:{' '}
                <code className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono text-amber-950 dark:bg-amber-900/80 dark:text-amber-200">
                  {resolvedEnv}
                </code>
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <FileText className="h-3 w-3" />
              See <code className="font-mono underline">{resolvedGuide}</code>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
