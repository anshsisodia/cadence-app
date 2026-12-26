import { AlertCircle, CheckCircle2, Gauge } from 'lucide-react';
import type { SpeechAssessment } from '../types';
import { Badge } from './Badge';
import { Card } from './Card';
import { ProgressRing } from './ProgressRing';

function barTone(score: number): string {
  if (score >= 80) return 'bg-brand-500';
  if (score >= 60) return 'bg-amber-500';
  return 'bg-rose-500';
}

export function SpeechAssessmentCard({
  assessment,
  title = 'Speech Performance Report',
}: {
  assessment: SpeechAssessment;
  title?: string;
}) {
  const fillerEntries: Array<[string, number]> = Array.isArray(assessment.fillerWordsJson)
    ? assessment.fillerWordsJson.map((x) => [x.word, x.count])
    : Object.entries(assessment.fillerWordsJson ?? {});

  const metrics: Array<{ label: string; score: number | null; note?: string }> = [
    { label: 'Fluency', score: assessment.fluencyScore },
    { label: 'Grammar', score: assessment.grammarScore },
    { label: 'Vocabulary', score: assessment.vocabularyScore },
    {
      label: 'Pronunciation',
      score: assessment.pronunciationScore,
      note: assessment.pronunciationScore === null ? 'Not configured (Azure required)' : undefined,
    },
    { label: 'Speech Pace', score: assessment.speechPaceScore, note: `${assessment.speechPaceWpm} WPM` },
    { label: 'Sentence Structure', score: assessment.sentenceStructureScore },
    { label: 'Clarity', score: assessment.clarityScore },
  ];

  return (
    <Card className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-4">
          <ProgressRing
            value={assessment.overallScore}
            size={84}
            strokeWidth={8}
            colorClass={
              assessment.overallScore >= 80
                ? 'text-brand-500'
                : assessment.overallScore >= 60
                  ? 'text-amber-500'
                  : 'text-rose-500'
            }
          >
            <span className="text-xl font-display font-bold text-slate-900 dark:text-white leading-none">
              {assessment.overallScore}
            </span>
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              OVERALL
            </span>
          </ProgressRing>
          <div>
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              {title}
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              <Badge tone="brand">CEFR {assessment.estimatedCefr}</Badge>
              <Badge tone="sky">
                <Gauge className="h-3 w-3" /> {assessment.speechPaceWpm} WPM
              </Badge>
              <Badge tone={assessment.fillerWordCount > 3 ? 'rose' : 'emerald'}>
                {assessment.fillerWordCount} filler{assessment.fillerWordCount === 1 ? '' : 's'}
              </Badge>
              <Badge tone={assessment.hesitationCount > 3 ? 'amber' : 'slate'}>
                {assessment.hesitationCount} hesitation{assessment.hesitationCount === 1 ? '' : 's'}
              </Badge>
            </div>
          </div>
        </div>
        {assessment.providerUsed && (
          <span className="text-[11px] font-medium text-slate-400">
            Analyzer: {assessment.providerUsed}
          </span>
        )}
      </div>

      {/* All metric bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
        {metrics.map((m) => (
          <div key={m.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">{m.label}</span>
              {m.score === null ? (
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  {m.note ?? 'Not configured'}
                </span>
              ) : (
                <span className="font-bold text-slate-900 dark:text-white">
                  {m.score}/100{' '}
                  {m.note && <span className="font-normal text-slate-400">({m.note})</span>}
                </span>
              )}
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              {m.score === null ? (
                <div className="h-full w-full bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(245,158,11,0.18)_6px,rgba(245,158,11,0.18)_12px)]" />
              ) : (
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barTone(m.score)}`}
                  style={{ width: `${Math.max(4, Math.min(100, m.score))}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Filler word breakdown */}
      {fillerEntries.length > 0 && (
        <div className="rounded-xl bg-slate-50 dark:bg-slateink-950 border border-slate-200/70 dark:border-slate-800 p-3.5">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Detected filler words
          </p>
          <div className="flex flex-wrap gap-2">
            {fillerEntries.map(([word, count]) => (
              <Badge key={word} tone="rose">
                &ldquo;{word}&rdquo; × {count}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Strengths & Improvements */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20 p-3.5">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-2">
            <CheckCircle2 className="h-4 w-4" /> Strengths
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
            {assessment.strengths.length > 0 ? (
              assessment.strengths.map((s) => <li key={s}>{s}</li>)
            ) : (
              <li>Completed session — keep building momentum!</li>
            )}
          </ul>
        </div>
        <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/20 p-3.5">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-2">
            <AlertCircle className="h-4 w-4" /> Focus Next
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
            {assessment.improvements.length > 0 ? (
              assessment.improvements.map((s) => <li key={s}>{s}</li>)
            ) : (
              <li>Try a longer topic or roleplay to stretch fluency.</li>
            )}
          </ul>
        </div>
      </div>
    </Card>
  );
}
