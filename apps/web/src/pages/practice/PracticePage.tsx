import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Mic,
  Sparkles,
  Square,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { GrammarMistake, IELTSAttempt, NavPage, RoleplayScenario } from '../../types';
import { createSttSession, formatDateShort, formatDuration, hasSpeechRecognition, type SttSession } from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Select, Textarea } from '../../components/Input';
import { LoadingState } from '../../components/LoadingState';
import { MistakeCard } from '../../components/MistakeCard';

type PracticeTab = 'roleplays' | 'ielts' | 'mistakes';

export function PracticePage({
  initialTab = 'roleplays',
  onNavigate,
}: {
  initialTab?: PracticeTab;
  onNavigate: (page: NavPage, context?: Record<string, any>) => void;
}) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const accent = user?.profile?.preferredAccent ?? 'US';

  const [tab, setTab] = useState<PracticeTab>(initialTab);

  // Roleplays
  const [scenarios, setScenarios] = useState<RoleplayScenario[]>([]);
  const [rpCategory, setRpCategory] = useState('');
  const [rpDiff, setRpDiff] = useState('');
  const [loadingRp, setLoadingRp] = useState(true);
  const [startingRpId, setStartingRpId] = useState<string | null>(null);

  // IELTS
  const [ieltsPrompts, setIeltsPrompts] = useState<Record<string, any[]>>({});
  const [ieltsPart, setIeltsPart] = useState<'PART_1' | 'PART_2' | 'PART_3' | 'FULL_MOCK'>('PART_1');
  const [activePromptIdx, setActivePromptIdx] = useState(0);
  const [ieltsTranscript, setIeltsTranscript] = useState('');
  const [ieltsRecording, setIeltsRecording] = useState(false);
  const [ieltsSeconds, setIeltsSeconds] = useState(0);
  const [ieltsHistory, setIeltsHistory] = useState<IELTSAttempt[]>([]);
  const [latestIelts, setLatestIelts] = useState<any>(null);
  const [submittingIelts, setSubmittingIelts] = useState(false);
  const sttRef = useRef<SttSession | null>(null);
  const timerRef = useRef<number | null>(null);

  // Mistakes
  const [mistakes, setMistakes] = useState<GrammarMistake[]>([]);
  const [loadingMistakes, setLoadingMistakes] = useState(true);

  const loadRoleplays = useCallback(async () => {
    setLoadingRp(true);
    try {
      const qs = new URLSearchParams();
      if (rpCategory) qs.set('category', rpCategory);
      if (rpDiff) qs.set('difficulty', rpDiff);
      const res = await api.get<any>(`/practice/roleplays${qs.toString() ? `?${qs}` : ''}`);
      const data = unwrap<any>(res);
      setScenarios(data?.scenarios ?? (Array.isArray(data) ? data : []));
    } catch {
      // silent
    } finally {
      setLoadingRp(false);
    }
  }, [rpCategory, rpDiff]);

  const loadIelts = useCallback(async () => {
    try {
      const [pRes, hRes] = await Promise.all([
        api.get<any>('/practice/ielts/prompts'),
        api.get<any>('/practice/ielts/history'),
      ]);
      const pData = unwrap<any>(pRes);
      setIeltsPrompts(pData?.prompts ?? pData?.parts ?? pData ?? {});
      const hData = unwrap<any>(hRes);
      setIeltsHistory(hData?.attempts ?? hData?.history ?? (Array.isArray(hData) ? hData : []));
    } catch {
      // silent
    }
  }, []);

  const loadMistakes = useCallback(async () => {
    setLoadingMistakes(true);
    try {
      const res = await api.get<any>('/mistakes');
      const data = unwrap<any>(res);
      setMistakes(data?.mistakes ?? (Array.isArray(data) ? data : []));
    } catch {
      // silent
    } finally {
      setLoadingMistakes(false);
    }
  }, []);

  useEffect(() => {
    loadRoleplays();
  }, [loadRoleplays]);

  useEffect(() => {
    loadIelts();
    loadMistakes();
    return () => {
      sttRef.current?.stop();
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [loadIelts, loadMistakes]);

  const startRoleplay = async (s: RoleplayScenario) => {
    setStartingRpId(s.id);
    try {
      const res = await api.post<any>('/tutor/conversations', {
        title: `Roleplay: ${s.title}`,
        topic: s.title,
        mode: 'ROLEPLAY',
        difficulty: s.difficulty,
        roleplayScenarioId: s.id,
      });
      const conv = unwrap<any>(res)?.conversation ?? unwrap<any>(res);
      onNavigate('tutor', { tab: 'text', conversationId: conv?.id });
    } catch (err) {
      pushToast({
        title: 'Could not launch roleplay',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setStartingRpId(null);
    }
  };

  const partKey = ieltsPart === 'FULL_MOCK' ? 'PART_2' : ieltsPart;
  const partCards: any[] = Array.isArray(ieltsPrompts[partKey]) ? ieltsPrompts[partKey] : [];
  const currentCue = partCards[activePromptIdx % Math.max(1, partCards.length)];

  const toggleIeltsRecord = () => {
    if (ieltsRecording) {
      sttRef.current?.stop();
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIeltsRecording(false);
      return;
    }
    if (!hasSpeechRecognition()) {
      pushToast({ title: 'Type or paste your IELTS response below.', variant: 'info' });
      return;
    }
    setIeltsSeconds(0);
    setIeltsRecording(true);
    timerRef.current = window.setInterval(() => setIeltsSeconds((s) => s + 1), 1000);
    const stt = createSttSession({
      onTranscript: (finalT, interimT) => setIeltsTranscript(`${finalT} ${interimT}`.trim()),
      onEnd: () => setIeltsRecording(false),
    });
    sttRef.current = stt;
    stt.start();
  };

  const handleSubmitIelts = async () => {
    if (!ieltsTranscript.trim() || !currentCue) return;
    setSubmittingIelts(true);
    try {
      const words = ieltsTranscript.trim().split(/\s+/).filter(Boolean).length;
      const duration = Math.max(10, ieltsSeconds || Math.round((words / 130) * 60));
      const res = await api.post<any>('/practice/ielts/attempt', {
        part: ieltsPart,
        cueCardTitle: currentCue.title ?? 'IELTS Speaking Cue',
        cueCardPrompts: currentCue.prompts ?? [],
        transcript: ieltsTranscript.trim(),
        durationSeconds: duration,
      });
      const data = unwrap<any>(res);
      setLatestIelts(data?.attempt ?? data);
      pushToast({ title: 'IELTS estimate generated!', variant: 'success' });
      loadIelts();
    } catch (err) {
      pushToast({
        title: 'Evaluation failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setSubmittingIelts(false);
    }
  };

  const patchMistake = async (m: GrammarMistake, body: Record<string, boolean>) => {
    try {
      const res = await api.patch<any>(`/mistakes/${m.id}`, body);
      const updated = unwrap<any>(res)?.mistake ?? unwrap<any>(res);
      setMistakes((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...updated } : x)));
    } catch {
      pushToast({ title: 'Could not update mistake', variant: 'error' });
    }
  };

  const categories = [...new Set(scenarios.map((s) => s.category))];

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold">Practice</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-world roleplays, IELTS speaking estimates, and targeted mistake revision.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slateink-800 self-start">
          {([
            ['roleplays', 'Roleplays', Briefcase],
            ['ielts', 'IELTS Prep', Award],
            ['mistakes', `Mistakes (${mistakes.filter((m) => !m.isMastered).length})`, CheckCircle2],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-950 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* ROLEPLAYS */}
      {tab === 'roleplays' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Select value={rpCategory} onChange={(e) => setRpCategory(e.target.value)} className="!w-auto min-w-[160px]">
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select value={rpDiff} onChange={(e) => setRpDiff(e.target.value)} className="!w-auto min-w-[150px]">
              <option value="">All Levels</option>
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </Select>
          </div>

          {loadingRp ? (
            <LoadingState label="Loading roleplay scenarios…" />
          ) : scenarios.length === 0 ? (
            <EmptyState title="No scenarios found" description="Try clearing the category or level filters." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {scenarios.map((s) => (
                <Card key={s.id} interactive className="flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="brand">{s.category}</Badge>
                      <Badge tone="slate">{s.difficulty}</Badge>
                    </div>
                    <h3 className="text-base font-display font-bold">{s.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{s.description}</p>
                    <p className="text-[11px] text-slate-500">
                      <strong>You:</strong> {s.userRole} · <strong>AI:</strong> {s.aiRole}
                    </p>
                  </div>
                  <Button size="sm" fullWidth loading={startingRpId === s.id} onClick={() => startRoleplay(s)}>
                    Start Roleplay
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* IELTS */}
      {tab === 'ielts' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
            <strong>Estimate — not an official IELTS result.</strong> Scores are automated estimates to guide practice; phonetic grading requires Azure Speech.
          </div>

          <div className="flex flex-wrap gap-2">
            {(['PART_1', 'PART_2', 'PART_3', 'FULL_MOCK'] as const).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={ieltsPart === p ? 'primary' : 'outline'}
                onClick={() => {
                  setIeltsPart(p);
                  setActivePromptIdx(0);
                  setLatestIelts(null);
                }}
              >
                {p.replace('_', ' ')}
              </Button>
            ))}
          </div>

          {currentCue && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge tone="sky">{ieltsPart.replace('_', ' ')}</Badge>
                  <h2 className="text-lg font-display font-bold mt-2">{currentCue.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="slate"><Clock className="h-3 w-3" /> {formatDuration(ieltsSeconds)}</Badge>
                  <Button variant="ghost" size="sm" onClick={() => setActivePromptIdx((i) => i + 1)}>
                    Next Cue
                  </Button>
                </div>
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-5">
                {(currentCue.prompts ?? []).map((pt: string) => <li key={pt}>{pt}</li>)}
              </ul>

              <div className="flex flex-wrap gap-2">
                <Button variant={ieltsRecording ? 'danger' : 'primary'} onClick={toggleIeltsRecord}>
                  {ieltsRecording ? <><Square className="h-4 w-4 fill-current" /> Stop Recording</> : <><Mic className="h-4 w-4" /> Record Response</>}
                </Button>
              </div>

              <Textarea
                rows={5}
                value={ieltsTranscript}
                onChange={(e) => setIeltsTranscript(e.target.value)}
                placeholder="Speak above or paste your IELTS response transcript here…"
              />

              <Button loading={submittingIelts} disabled={!ieltsTranscript.trim()} onClick={handleSubmitIelts}>
                <Sparkles className="h-4 w-4" /> Score Estimate
              </Button>
            </Card>
          )}

          {latestIelts && (
            <Card className="border-brand-200 bg-brand-50/40 dark:border-brand-800 dark:bg-brand-900/20 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-display font-bold">
                  Estimated Band: {latestIelts.estimatedBand ?? latestIelts.overallBand ?? '—'}
                </h3>
                <Badge tone="amber">Estimate — not official</Badge>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {latestIelts.feedbackSummary ?? latestIelts.feedback ?? 'Great practice run! Keep expanding details and linking words.'}
              </p>
            </Card>
          )}

          <Card>
            <h3 className="text-sm font-display font-bold mb-3">IELTS Attempt History</h3>
            {ieltsHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No IELTS attempts yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ieltsHistory.map((h: any) => (
                  <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold">{h.cueCardTitle ?? h.part?.replace('_', ' ')}</p>
                      <p className="text-slate-500">{formatDateShort(h.createdAt)}</p>
                    </div>
                    <Badge tone="brand">Est. Band {h.estimatedBand ?? h.overallBand}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* MISTAKE REVISION LIST */}
      {tab === 'mistakes' && (
        loadingMistakes ? (
          <LoadingState label="Loading mistake revision list…" />
        ) : mistakes.length === 0 ? (
          <EmptyState
            title="No grammar mistakes logged yet"
            description="Complete a Voice Call or IELTS attempt — detected phrasing upgrades are saved here automatically."
          />
        ) : (
          <div className="space-y-3">
            {mistakes.map((m) => (
              <MistakeCard
                key={m.id}
                mistake={m}
                accent={accent}
                onToggleMaster={(x) => patchMistake(x, { isMastered: !x.isMastered })}
                onToggleSave={(x) => patchMistake(x, { savedForRevision: !x.savedForRevision })}
                onPracticeAgain={(x) => {
                  patchMistake(x, { incrementPractice: true });
                  pushToast({
                    title: 'Read aloud 3 times!',
                    description: x.correctedSentence,
                    variant: 'info',
                  });
                }}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}
