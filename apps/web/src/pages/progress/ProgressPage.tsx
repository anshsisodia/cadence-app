import { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Mic,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const ACHIEVEMENT_ICONS: Record<string, LucideIcon> = {
  mic: Mic,
  flame: Flame,
  zap: Zap,
  crown: Crown,
  book: BookOpen,
  award: Award,
  bookmark: Bookmark,
  users: Users,
  target: Target,
  sparkles: Sparkles,
  'trending-up': TrendingUp,
  'check-circle': CheckCircle2,
};
import { api, unwrap } from '../../api/client';
import { formatDateShort, formatDuration } from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { LoadingState } from '../../components/LoadingState';
import { MiniBarChart } from '../../components/MiniBarChart';
import { MiniLineChart } from '../../components/MiniLineChart';
import { Modal } from '../../components/Modal';
import { SpeechAssessmentCard } from '../../components/SpeechAssessmentCard';

export function ProgressPage() {
  const [analytics, setAnalytics] = useState<any>(null);
  const [gamification, setGamification] = useState<any>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState<any>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [aRes, gRes, sRes] = await Promise.all([
          api.get<any>('/progress/analytics'),
          api.get<any>('/progress/gamification'),
          api.get<any>('/speaking/sessions'),
        ]);
        if (!mounted) return;
        setAnalytics(unwrap<any>(aRes));
        setGamification(unwrap<any>(gRes));
        const sData = unwrap<any>(sRes);
        setSessions(sData?.sessions ?? (Array.isArray(sData) ? sData : []));
      } catch {
        // silent
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <LoadingState label="Crunching your speaking analytics…" />;

  const speakingTime = analytics?.speakingTime ?? {};
  const trendRaw: any[] = analytics?.trend ?? analytics?.scoreTrend ?? [];
  const lineSeries = [
    {
      name: 'Fluency',
      color: '#14A385',
      values: trendRaw.map((t) => ({ label: t.label ?? t.date?.slice(5) ?? '', value: t.fluency ?? null })),
    },
    {
      name: 'Grammar',
      color: '#0EA5E9',
      values: trendRaw.map((t) => ({ label: t.label ?? t.date?.slice(5) ?? '', value: t.grammar ?? null })),
    },
    {
      name: 'Vocabulary',
      color: '#8B5CF6',
      values: trendRaw.map((t) => ({ label: t.label ?? t.date?.slice(5) ?? '', value: t.vocabulary ?? null })),
    },
    {
      name: 'Pronunciation',
      color: '#F59E0B',
      values: trendRaw.map((t) => ({ label: t.label ?? t.date?.slice(5) ?? '', value: t.pronunciation ?? null })),
    },
  ];

  const mistakeBreakdown: Array<{ category: string; count: number }> =
    analytics?.mistakeBreakdown ?? analytics?.commonMistakes ?? [];
  const barMistakes = mistakeBreakdown.map((m) => ({
    label: m.category.replace(/_/g, ' ').slice(0, 10),
    value: m.count,
  }));

  const achievements: any[] = gamification?.achievements ?? [];
  const dailyChallenges: any[] = gamification?.dailyChallenges ?? [];
  const xpLedger: any[] = gamification?.xpTransactions ?? gamification?.recentXp ?? [];

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-display font-bold">Progress &amp; Analytics</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Track speaking volume, skill growth, common mistake patterns, and earned badges.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-brand-500" /> Today / Week
          </p>
          <p className="text-2xl font-display font-bold mt-2">
            {speakingTime.daily ?? speakingTime.todayMinutes ?? 0}m{' '}
            <span className="text-sm text-slate-400 font-normal">
              / {speakingTime.weekly ?? speakingTime.weekMinutes ?? 0}m
            </span>
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-sky-500" /> Monthly speaking
          </p>
          <p className="text-2xl font-display font-bold mt-2">
            {speakingTime.monthly ?? speakingTime.monthMinutes ?? 0}m
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 text-amber-500" /> Current / Best Streak
          </p>
          <p className="text-2xl font-display font-bold mt-2">
            {gamification?.currentStreak ?? 0}d{' '}
            <span className="text-sm text-slate-400 font-normal">
              / {gamification?.longestStreak ?? 0}d
            </span>
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-violet-500" /> Total XP
          </p>
          <p className="text-2xl font-display font-bold mt-2">
            {gamification?.xp ?? gamification?.totalXp ?? 0}
          </p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <h2 className="text-base font-display font-bold mb-1">Skill Score Trends</h2>
          <p className="text-xs text-slate-500 mb-3">
            Fluency, grammar, vocabulary, and pronunciation (when Azure Speech is configured).
          </p>
          <MiniLineChart series={lineSeries} />
        </Card>

        <Card className="lg:col-span-5">
          <h2 className="text-base font-display font-bold mb-1">Common Mistake Categories</h2>
          <p className="text-xs text-slate-500 mb-3">
            Focus drills on your top recurring areas.
          </p>
          <MiniBarChart data={barMistakes} barColorClass="bg-amber-500" />
        </Card>
      </div>

      {/* Gamification: Challenges & Achievements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 space-y-3">
          <h2 className="text-base font-display font-bold flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" /> Daily Challenges
          </h2>
          {dailyChallenges.length === 0 ? (
            <p className="text-xs text-slate-400">Practice 5+ minutes today to keep your streak burning!</p>
          ) : (
            <div className="space-y-2.5">
              {dailyChallenges.map((c, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold">{c.title ?? c.label}</p>
                    <p className="text-slate-500">
                      {c.progress ?? 0} / {c.target ?? 1}
                    </p>
                  </div>
                  <Badge tone={c.completed ? 'emerald' : 'amber'}>
                    {c.completed ? 'Done' : `+${c.xpReward ?? 20} XP`}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          {xpLedger.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Recent XP</p>
              {xpLedger.slice(0, 5).map((tx: any, i: number) => (
                <div key={tx.id ?? i} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300 truncate">{tx.reason ?? tx.source}</span>
                  <span className="font-bold text-brand-600 dark:text-brand-400">+{tx.amount} XP</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7 space-y-3">
          <h2 className="text-base font-display font-bold flex items-center gap-2">
            <Award className="h-4 w-4 text-brand-600 dark:text-brand-400" /> Achievements &amp; Badges
          </h2>
          {achievements.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">Complete lessons and speaking sessions to unlock badges.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {achievements.map((a: any) => {
                const unlocked = Boolean(a.unlocked ?? a.unlockedAt);
                const IconComp = ACHIEVEMENT_ICONS[a.icon] ?? Award;
                return (
                  <div
                    key={a.id ?? a.code}
                    className={`rounded-xl border p-3 flex items-start gap-3 ${
                      unlocked
                        ? 'border-amber-200 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-950/20'
                        : 'border-slate-200 opacity-70 dark:border-slate-800'
                    }`}
                  >
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                        unlocked
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <IconComp className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{a.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Session History */}
      <Card>
        <h2 className="text-base font-display font-bold mb-3">Speaking Session History</h2>
        {sessions.length === 0 ? (
          <EmptyState
            title="No sessions recorded yet"
            description="Your Voice Call Studio and practice analyses will appear here."
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{s.topic}</p>
                  <p className="text-xs text-slate-500">
                    {s.sessionType.replace(/_/g, ' ')} · {formatDuration(s.durationSeconds)} · {s.wordCount} words · {formatDateShort(s.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {s.assessment && (
                    <Badge tone={s.assessment.overallScore >= 80 ? 'emerald' : 'brand'}>
                      {s.assessment.overallScore}/100 ({s.assessment.estimatedCefr})
                    </Badge>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedSession(s)}
                    className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400"
                  >
                    View report
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={Boolean(selectedSession)} onClose={() => setSelectedSession(null)} title={selectedSession?.topic} size="lg">
        {selectedSession?.assessment ? (
          <SpeechAssessmentCard assessment={selectedSession.assessment} />
        ) : (
          <p className="text-sm text-slate-500">No assessment stored for this session.</p>
        )}
        {selectedSession?.transcript && (
          <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slateink-950 p-4 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-bold mb-1">Transcript</p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
              {selectedSession.transcript}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
