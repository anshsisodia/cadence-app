import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Clock,
  Flame,
  MessageSquare,
  Mic,
  Play,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { api, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { NavPage } from '../../types';
import { formatDateShort, formatDuration } from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingState } from '../../components/LoadingState';
import { MiniBarChart } from '../../components/MiniBarChart';
import { ProgressRing } from '../../components/ProgressRing';

export function HomePage({
  onNavigate,
}: {
  onNavigate: (page: NavPage, context?: Record<string, any>) => void;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.get<any>('/dashboard');
        if (mounted) setData(unwrap<any>(res));
      } catch {
        if (mounted) setError('Could not load dashboard metrics right now.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) return <LoadingState label="Loading your speaking dashboard…" />;

  if (error || !data) {
    return (
      <Card className="text-center py-10">
        <p className="text-sm text-rose-600 dark:text-rose-400 mb-3">{error ?? 'Dashboard unavailable.'}</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </Card>
    );
  }

  const profile = data.profile ?? user?.profile;
  const dailyGoal = data.dailyGoal ?? { targetMinutes: 15, completedMinutes: 0, progressPct: 0, goalMet: false };
  const avgs = data.averages ?? {};
  const weeklyData = (data.weeklyProgress ?? []).map((d: any) => ({
    label: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    value: d.minutesPracticed ?? 0,
  }));

  const metricCards = [
    { label: 'Fluency', value: avgs.fluency, tone: 'text-brand-600 dark:text-brand-400' },
    { label: 'Grammar', value: avgs.grammar, tone: 'text-sky-600 dark:text-sky-400' },
    { label: 'Vocabulary', value: avgs.vocabulary, tone: 'text-violet-600 dark:text-violet-400' },
    {
      label: 'Pronunciation',
      value: avgs.pronunciation,
      tone: 'text-amber-600 dark:text-amber-400',
      nullLabel: 'Azure unconfigured',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Welcome & Daily Goal Hero */}
      <div className="rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-brand-50/40 to-sky-50/30 p-6 shadow-sm dark:border-slate-800 dark:from-slateink-900 dark:via-brand-950/30 dark:to-slateink-900">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">CEFR {profile?.currentLevel ?? 'B1'}</Badge>
              <Badge tone="amber">
                <Flame className="h-3 w-3" /> {profile?.currentStreak ?? 0}-day streak
              </Badge>
              <Badge tone="slate">
                <Clock className="h-3 w-3" /> {profile?.totalSpeakingMinutes ?? 0} total min
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white">
              Welcome back, {profile?.fullName?.split(' ')[0] || 'Learner'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {dailyGoal.goalMet
                ? 'Daily goal reached! Great consistency — try a bonus roleplay or vocabulary review.'
                : `You have ${Math.max(0, dailyGoal.targetMinutes - dailyGoal.completedMinutes)} minutes left to hit today's speaking goal.`}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <Button onClick={() => onNavigate('tutor', { tab: 'voice' })}>
                <Mic className="h-4 w-4" /> Start Voice Call
              </Button>
              <Button variant="outline" onClick={() => onNavigate('tutor', { tab: 'text' })}>
                <MessageSquare className="h-4 w-4" /> Chat with AI Tutor
              </Button>
            </div>
          </div>

          {/* Daily Goal Ring */}
          <div className="flex items-center gap-4 rounded-2xl border border-slate-200/70 bg-white/90 p-4 dark:border-slate-700/70 dark:bg-slateink-900/90 shrink-0">
            <ProgressRing value={dailyGoal.completedMinutes} max={dailyGoal.targetMinutes} size={86} strokeWidth={8}>
              <span className="text-lg font-display font-bold text-slate-900 dark:text-white leading-none">
                {dailyGoal.progressPct}%
              </span>
              <span className="text-[10px] font-medium text-slate-500">TODAY</span>
            </ProgressRing>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Daily Goal</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dailyGoal.completedMinutes} / {dailyGoal.targetMinutes} mins
              </p>
              <p className="text-xs font-semibold text-brand-700 dark:text-brand-400 mt-1">
                +{dailyGoal.xpEarnedToday ?? 0} XP today
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Skill Score Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {metricCards.map((m) => (
          <Card key={m.label} padding="sm">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{m.label}</p>
            {m.value === null || m.value === undefined ? (
              <div className="mt-2">
                <p className="text-2xl font-display font-bold text-slate-300 dark:text-slate-600">—</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                  {m.nullLabel ?? 'No sessions yet'}
                </p>
              </div>
            ) : (
              <div className="mt-2 flex items-baseline gap-1">
                <span className={`text-3xl font-display font-bold ${m.tone}`}>{m.value}</span>
                <span className="text-xs font-semibold text-slate-400">/100</span>
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Recommended Actions + Weekly Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Weekly Progress Chart */}
        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Weekly speaking minutes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {avgs.sessionsScored ?? 0} scored session{avgs.sessionsScored === 1 ? '' : 's'} total
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400 inline-flex items-center gap-1"
            >
              Full analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <MiniBarChart data={weeklyData} unit="m" />
        </Card>

        {/* Next Best Actions */}
        <div className="lg:col-span-5 space-y-4">
          {data.recommendedLesson && (
            <Card interactive padding="sm">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <Badge tone="sky"><BookOpen className="h-3 w-3" /> Recommended Lesson</Badge>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {data.recommendedLesson.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {data.recommendedLesson.course?.title} · {data.recommendedLesson.estimatedMinutes} min
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => onNavigate('learn', { lessonId: data.recommendedLesson.id, tab: 'grammar' })}
                >
                  <Play className="h-3.5 w-3.5 fill-current" /> Open
                </Button>
              </div>
            </Card>
          )}

          {data.recommendedRoleplay && (
            <Card interactive padding="sm">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <Badge tone="brand"><Sparkles className="h-3 w-3" /> Roleplay Practice</Badge>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {data.recommendedRoleplay.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {data.recommendedRoleplay.category} · {data.recommendedRoleplay.difficulty}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate('practice', { tab: 'roleplays' })}
                >
                  Try
                </Button>
              </div>
            </Card>
          )}

          {data.latestConversation && (
            <Card interactive padding="sm">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <Badge tone="slate">Resume Conversation</Badge>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {data.latestConversation.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {data.latestConversation.messageCount} messages
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate('tutor', { tab: 'text', conversationId: data.latestConversation.id })}
                >
                  Resume
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Recent Performance + Reminder Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Recent speaking sessions
            </h2>
            {(data.pendingMistakesCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('practice', { tab: 'mistakes' })}
                className="text-xs font-semibold text-amber-700 hover:underline dark:text-amber-400"
              >
                {data.pendingMistakesCount} mistakes to review →
              </button>
            )}
          </div>
          {!data.recentSessions?.length ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No speaking sessions yet. Start a Voice Call or IELTS practice to record your first report!
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentSessions.map((s: any) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{s.topic}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {s.sessionType.replace(/_/g, ' ')} · {formatDuration(s.durationSeconds)} · {formatDateShort(s.createdAt)}
                    </p>
                  </div>
                  {s.assessment ? (
                    <Badge tone={s.assessment.overallScore >= 80 ? 'emerald' : 'brand'}>
                      {s.assessment.overallScore}/100 ({s.assessment.estimatedCefr})
                    </Badge>
                  ) : (
                    <Badge tone="slate">Logged</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-white">
              <Bell className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              Daily Reminder
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {user?.profile?.reminderEnabled
                ? `Scheduled daily at ${user?.profile?.reminderTime ?? '20:00'} (${user?.profile?.timezone ?? 'Asia/Kolkata'}).`
                : 'Reminders are currently paused.'}
            </p>
          </div>
          <div className="rounded-xl bg-brand-50/70 dark:bg-brand-900/25 border border-brand-200/70 dark:border-brand-800 p-3 flex items-center gap-3">
            <Trophy className="h-5 w-5 text-brand-600 dark:text-brand-400 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-slate-900 dark:text-white">{profile?.totalXp ?? 0} Total XP</p>
              <p className="text-slate-600 dark:text-slate-400">Best streak: {profile?.longestStreak ?? 0} days</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => onNavigate('profile')}>
            Manage reminder settings
          </Button>
        </Card>
      </div>
    </div>
  );
}
