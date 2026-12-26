import { useState } from 'react';
import { Bookmark, CheckCircle2, RotateCcw, Volume2 } from 'lucide-react';
import type { GrammarMistake } from '../types';
import { playTutorAudio } from '../utils/speech';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';

export function MistakeCard({
  mistake,
  accent,
  onToggleMaster,
  onToggleSave,
  onPracticeAgain,
}: {
  mistake: GrammarMistake;
  accent?: string;
  onToggleMaster?: (m: GrammarMistake) => void;
  onToggleSave?: (m: GrammarMistake) => void;
  onPracticeAgain?: (m: GrammarMistake) => void;
}) {
  const [playing, setPlaying] = useState(false);

  const handlePlay = async () => {
    setPlaying(true);
    await playTutorAudio(mistake.correctedSentence, accent, () => setPlaying(false));
  };

  return (
    <Card padding="sm" className={mistake.isMastered ? 'opacity-75' : ''}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Badge tone={mistake.isMastered ? 'emerald' : 'sky'}>
            {mistake.category.replace(/_/g, ' ')}
          </Badge>
          {mistake.isMastered && <Badge tone="emerald">Mastered</Badge>}
          {mistake.practiceCount > 0 && (
            <span className="text-[11px] text-slate-400 font-medium">
              Practiced {mistake.practiceCount}×
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handlePlay}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-900/30 transition-colors"
          aria-label="Play corrected sentence audio"
        >
          <Volume2 className="h-3.5 w-3.5" /> {playing ? 'Playing…' : 'Listen'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
        <div className="rounded-xl bg-rose-50/70 border border-rose-200/70 dark:bg-rose-950/30 dark:border-rose-900/60 p-3">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-1">
            Original
          </span>
          <p className="text-sm text-rose-950 dark:text-rose-100 line-through decoration-rose-400/60">
            {mistake.originalSentence}
          </p>
        </div>
        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 dark:bg-emerald-950/30 dark:border-emerald-900/60 p-3">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
            Corrected
          </span>
          <p className="text-sm font-medium text-emerald-950 dark:text-emerald-100">
            {mistake.correctedSentence}
          </p>
        </div>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-2">
        {mistake.explanation}
      </p>

      {mistake.alternativeExpression && (
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          <span className="font-semibold text-slate-700 dark:text-slate-300">More natural:</span>{' '}
          &ldquo;{mistake.alternativeExpression}&rdquo;
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        {onPracticeAgain && (
          <Button variant="outline" size="sm" onClick={() => onPracticeAgain(mistake)}>
            <RotateCcw className="h-3.5 w-3.5" /> Practice Again
          </Button>
        )}
        {onToggleMaster && (
          <Button
            variant={mistake.isMastered ? 'ghost' : 'primary'}
            size="sm"
            onClick={() => onToggleMaster(mistake)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {mistake.isMastered ? 'Unmark Mastered' : 'Mark Mastered'}
          </Button>
        )}
        {onToggleSave && (
          <Button variant="ghost" size="sm" onClick={() => onToggleSave(mistake)}>
            <Bookmark className="h-3.5 w-3.5" fill={mistake.savedForRevision ? 'currentColor' : 'none'} />
            {mistake.savedForRevision ? 'Saved' : 'Save'}
          </Button>
        )}
      </div>
    </Card>
  );
}
