import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mic,
  MicOff,
  Sparkles,
  Square,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { EnglishAccent, EnglishLevel } from '../../types';
import { createSttSession, hasSpeechRecognition, type SttSession } from '../../utils/speech';
import { BrandLogo } from '../../components/BrandLogo';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input, Select, Textarea } from '../../components/Input';
import { Badge } from '../../components/Badge';

const OBJECTIVES = [
  { code: 'fluency', label: 'Daily conversational fluency' },
  { code: 'interviews', label: 'Job interviews & career growth' },
  { code: 'ielts', label: 'IELTS speaking preparation' },
  { code: 'grammar', label: 'Cleaner grammar & structure' },
  { code: 'pronunciation', label: 'Clearer pronunciation & accent' },
  { code: 'presentations', label: 'Meetings & public speaking' },
];

const LEVELS: Array<{ id: EnglishLevel; title: string; desc: string }> = [
  { id: 'A1', title: 'A1 · Beginner', desc: 'Simple greetings & basic everyday sentences.' },
  { id: 'A2', title: 'A2 · Elementary', desc: 'Routine exchanges & short familiar topics.' },
  { id: 'B1', title: 'B1 · Intermediate', desc: 'Can share opinions & stories with occasional pauses.' },
  { id: 'B2', title: 'B2 · Upper Intermediate', desc: 'Comfortable in meetings & detailed discussions.' },
  { id: 'C1', title: 'C1 · Advanced', desc: 'Expressive & fluent, refining nuance and polish.' },
  { id: 'C2', title: 'C2 · Proficient', desc: 'Near-native precision across complex domains.' },
];

const ACCENTS: Array<{ id: EnglishAccent; label: string }> = [
  { id: 'NEUTRAL', label: 'International / Neutral' },
  { id: 'US', label: 'American (US)' },
  { id: 'UK', label: 'British (UK)' },
  { id: 'INDIAN', label: 'Indian' },
  { id: 'AUSTRALIAN', label: 'Australian' },
  { id: 'CANADIAN', label: 'Canadian' },
];

const DIFFICULTIES = [
  'Hesitation & pauses',
  'Thinking in native language first',
  'Grammar mistakes while speaking',
  'Limited vocabulary under pressure',
  'Speaking too fast or too slow',
  'Filler words (um, uh, like)',
  'Lack of speaking confidence',
  'Pronunciation clarity',
];

const TOTAL_STEPS = 11;

export function OnboardingPage({ onComplete }: { onComplete: () => void }) {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [step, setStep] = useState(Math.min(TOTAL_STEPS, Math.max(1, user?.profile?.onboardingStep ?? 1)));
  const [fullName, setFullName] = useState(user?.profile?.fullName ?? '');
  const [nativeLanguage, setNativeLanguage] = useState(user?.profile?.nativeLanguage ?? 'Hindi');
  const [objectives, setObjectives] = useState<string[]>(['fluency', 'interviews']);
  const [currentLevel, setCurrentLevel] = useState<EnglishLevel>(user?.profile?.currentLevel ?? 'B1');
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState<number>(user?.profile?.dailyTargetMinutes ?? 15);
  const [preferredAccent, setPreferredAccent] = useState<EnglishAccent>(user?.profile?.preferredAccent ?? 'NEUTRAL');
  const [difficulties, setDifficulties] = useState<string[]>(user?.profile?.difficulties ?? []);
  const [careerGoal, setCareerGoal] = useState(user?.profile?.careerGoal ?? '');
  const [personalGoal, setPersonalGoal] = useState(user?.profile?.personalGoal ?? '');

  // Step 9: Initial assessment
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const [micPermission, setMicPermission] = useState<boolean>(false);
  const [assessmentResult, setAssessmentResult] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [roadmapPreview, setRoadmapPreview] = useState<any>(null);
  const sttRef = useRef<SttSession | null>(null);
  const recStartRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      sttRef.current?.stop();
    };
  }, []);

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const persistStep = async (nextStep: number, extra: Record<string, unknown> = {}) => {
    setSaving(true);
    try {
      await api.post('/onboarding/step', {
        step: nextStep,
        fullName: fullName.trim() || undefined,
        objectives: OBJECTIVES.filter((o) => objectives.includes(o.code)),
        currentLevel,
        dailyTargetMinutes,
        preferredAccent,
        difficulties,
        careerGoal: careerGoal.trim() || null,
        personalGoal: personalGoal.trim() || null,
        micPermissionGranted: micPermission,
        ...extra,
      });
      if (nativeLanguage && step === 2) {
        await api.patch('/auth/profile', { nativeLanguage });
      }
      setStep(nextStep);
    } catch (err) {
      pushToast({
        title: 'Could not save step',
        description: err instanceof ApiError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStartMic = async () => {
    if (!hasSpeechRecognition()) {
      pushToast({
        title: 'Live dictation unavailable',
        description: 'You can type a short 2–3 sentence intro below for your baseline assessment.',
        variant: 'info',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
      stream?.getTracks().forEach((t) => t.stop());
      setMicPermission(true);
    } catch {
      setMicPermission(false);
      pushToast({
        title: 'Microphone permission denied',
        description: 'No problem — type your response below to complete the baseline.',
        variant: 'warning',
      });
      return;
    }

    const stt = createSttSession({
      onTranscript: (finalT, interimT) => {
        setTranscript(`${finalT} ${interimT}`.trim());
      },
      onError: () => {
        setRecording(false);
      },
      onEnd: () => {
        setRecording(false);
      },
    });
    sttRef.current = stt;
    if (stt.start()) {
      recStartRef.current = Date.now();
      setRecording(true);
    }
  };

  const handleStopMic = () => {
    sttRef.current?.stop();
    setRecording(false);
  };

  const handleRunAssessment = async () => {
    handleStopMic();
    const text = transcript.trim();
    if (!text) {
      pushToast({ title: 'Please speak or type a brief intro first.', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const words = text.split(/\s+/).filter(Boolean).length;
      const elapsed = recStartRef.current ? Math.round((Date.now() - recStartRef.current) / 1000) : 0;
      const durationSeconds = elapsed >= 3 ? elapsed : Math.max(10, Math.round((words / 130) * 60));

      const res = await api.post<any>('/onboarding/assessment', {
        transcript: text,
        durationSeconds,
      });
      const data = unwrap<any>(res);
      setAssessmentResult(data?.assessment ?? data);
      if (data?.plan) setRoadmapPreview(data.plan);
      pushToast({ title: 'Baseline assessment saved!', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Assessment failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await api.post('/onboarding/complete', {});
      await refreshUser();
      pushToast({ title: 'Your Cadence roadmap is ready!', variant: 'success' });
      onComplete();
    } catch (err) {
      pushToast({
        title: 'Could not finalize onboarding',
        description: err instanceof ApiError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const loadRoadmapPreview = async () => {
    try {
      const res = await api.get<any>('/learn/roadmap');
      const data = unwrap<any>(res);
      setRoadmapPreview(data?.plan ?? data?.roadmap ?? data);
    } catch {
      // Fallback preview generated locally from user selections
    }
  };

  const progressPct = Math.round((step / TOTAL_STEPS) * 100);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slateink-950 flex flex-col">
      {/* Header */}
      <header className="px-5 py-4 max-w-3xl w-full mx-auto flex items-center justify-between gap-4">
        <BrandLogo size="sm" />
        <div className="flex-1 max-w-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
            <span>Step {step} of {TOTAL_STEPS}</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-brand-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleFinish}
          className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          Skip setup
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <Card padding="lg" className="w-full max-w-2xl shadow-lg animate-fade-up">
          {step === 1 && (
            <div className="text-center space-y-5 py-6">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300 mx-auto">
                <Sparkles className="h-8 w-8" />
              </div>
              <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">
                Welcome to Cadence
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                In 2 quick minutes, we&apos;ll tailor your daily speaking goal, grammar path, accent coaching, and personalized learning roadmap.
              </p>
              <Button size="lg" onClick={() => setStep(2)}>
                Let&apos;s Personalize <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">What should we call you?</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Sharing your native language helps us highlight common interference patterns.
              </p>
              <Input
                id="ob-name"
                label="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your name"
              />
              <Select
                id="ob-lang"
                label="Native language"
                value={nativeLanguage}
                onChange={(e) => setNativeLanguage(e.target.value)}
              >
                {['Hindi', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Spanish', 'Portuguese', 'Arabic', 'Mandarin', 'Japanese', 'Korean', 'French', 'German', 'Other'].map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </Select>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">What are your main learning goals?</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">Select one or more objectives.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {OBJECTIVES.map((obj) => {
                  const selected = objectives.includes(obj.code);
                  return (
                    <button
                      key={obj.code}
                      type="button"
                      onClick={() => toggleItem(objectives, obj.code, setObjectives)}
                      className={`flex items-center gap-3 rounded-xl border p-3.5 text-left text-sm font-semibold transition-all ${
                        selected
                          ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/35 dark:text-brand-200'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                      }`}
                    >
                      <CheckCircle2 className={`h-4 w-4 shrink-0 ${selected ? 'text-brand-600 dark:text-brand-400' : 'text-slate-300 dark:text-slate-600'}`} />
                      <span>{obj.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">How would you rate your English today?</h2>
              <div className="space-y-2.5">
                {LEVELS.map((lvl) => {
                  const selected = currentLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setCurrentLevel(lvl.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                        selected
                          ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/35'
                          : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{lvl.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{lvl.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">Set your daily speaking goal</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Consistency beats intensity. You can adjust this anytime.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { min: 10, label: 'Casual' },
                  { min: 15, label: 'Steady' },
                  { min: 25, label: 'Focused' },
                  { min: 40, label: 'Intensive' },
                ].map((opt) => (
                  <button
                    key={opt.min}
                    type="button"
                    onClick={() => setDailyTargetMinutes(opt.min)}
                    className={`rounded-2xl border p-4 text-center transition-all ${
                      dailyTargetMinutes === opt.min
                        ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/35 dark:text-brand-200'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <p className="text-2xl font-display font-bold">{opt.min}</p>
                    <p className="text-xs font-medium opacity-80">min / day</p>
                    <p className="text-[11px] font-bold mt-1">{opt.label}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">Preferred English accent</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Used for vocabulary audio playback and listening preference.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setPreferredAccent(a.id)}
                    className={`rounded-xl border p-3.5 text-left text-sm font-semibold transition-all ${
                      preferredAccent === a.id
                        ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/35 dark:text-brand-200'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">What feels hardest when speaking?</h2>
              <div className="flex flex-wrap gap-2">
                {DIFFICULTIES.map((diff) => {
                  const selected = difficulties.includes(diff);
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => toggleItem(difficulties, diff, setDifficulties)}
                      className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition-all ${
                        selected
                          ? 'border-brand-500 bg-brand-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slateink-950 dark:text-slate-300'
                      }`}
                    >
                      {diff}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">Career &amp; personal goals</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Optional — helps Cadence tailor roleplays and conversation prompts.
              </p>
              <Input
                id="ob-career"
                label="Career goal"
                placeholder="e.g., Ace senior software engineer interviews"
                value={careerGoal}
                onChange={(e) => setCareerGoal(e.target.value)}
              />
              <Input
                id="ob-personal"
                label="Personal goal"
                placeholder="e.g., Speak naturally while traveling abroad"
                value={personalGoal}
                onChange={(e) => setPersonalGoal(e.target.value)}
              />
            </div>
          )}

          {step === 9 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">Quick speaking baseline</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Introduce yourself in 2–4 sentences: what do you do, and why are you improving your English?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {!recording ? (
                  <Button variant="outline" onClick={handleStartMic}>
                    <Mic className="h-4 w-4 text-brand-600" /> Record with Mic
                  </Button>
                ) : (
                  <Button variant="danger" onClick={handleStopMic}>
                    <Square className="h-4 w-4 fill-current" /> Stop Recording
                  </Button>
                )}
                {micPermission ? (
                  <Badge tone="emerald"><Mic className="h-3 w-3" /> Mic ready</Badge>
                ) : (
                  <Badge tone="slate"><MicOff className="h-3 w-3" /> Typing fallback available</Badge>
                )}
              </div>

              <Textarea
                id="ob-transcript"
                rows={4}
                placeholder="Speak above or type your short intro here…"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
              />

              <Button onClick={handleRunAssessment} loading={saving} disabled={!transcript.trim()}>
                <Sparkles className="h-4 w-4" /> Analyze Baseline
              </Button>

              {assessmentResult && (
                <div className="rounded-xl border border-brand-200 bg-brand-50/60 dark:border-brand-800 dark:bg-brand-900/20 p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand">Estimated {assessmentResult.estimatedLevel}</Badge>
                    <Badge tone="sky">Fluency {assessmentResult.fluencyScore}</Badge>
                    <Badge tone="emerald">Grammar {assessmentResult.grammarScore}</Badge>
                    <Badge tone="amber">Vocab {assessmentResult.vocabularyScore}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Pronunciation score is intentionally left blank until Azure Speech phonetic assessment is connected.
                  </p>
                </div>
              )}
            </div>
          )}

          {step === 10 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-display font-bold">Your personalized roadmap</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Built around Level <strong>{currentLevel}</strong> · <strong>{dailyTargetMinutes} min/day</strong> · <strong>{preferredAccent}</strong> accent.
              </p>
              <div className="space-y-2.5">
                {(roadmapPreview?.focusAreas ?? objectives.slice(0, 3)).map((item: string) => (
                  <div key={item} className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5">
                    <CheckCircle2 className="h-5 w-5 text-brand-500 shrink-0" />
                    <span className="text-sm font-semibold capitalize">{item.replace(/-/g, ' ')}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slateink-950 border border-slate-200/70 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p><strong>Daily:</strong> 1 short grammar/vocab drill + 5–10 min AI Tutor conversation</p>
                <p><strong>Weekly:</strong> 2 roleplay scenarios + mistake log review</p>
                <p><strong>Monthly:</strong> Full IELTS or speaking baseline benchmark check-in</p>
              </div>
            </div>
          )}

          {step === 11 && (
            <div className="text-center space-y-4 py-4">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-300 mx-auto animate-orb-speaking">
                <Mic className="h-7 w-7" />
              </div>
              <h2 className="text-2xl font-display font-bold">Meet Cadence, your AI Tutor</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                Practice anytime through natural chat or voice calls, earn XP streaks, review mistakes, and track steady fluency growth.
              </p>
              <Button size="lg" loading={saving} onClick={handleFinish}>
                Launch My Dashboard <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Footer nav buttons */}
          {step > 1 && step < 11 && (
            <div className="mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setStep((s) => Math.max(1, s - 1))}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              <Button
                loading={saving}
                onClick={async () => {
                  const next = step + 1;
                  await persistStep(next);
                  if (next === 10) loadRoadmapPreview();
                }}
              >
                {step === 9 && !assessmentResult ? 'Skip Assessment' : 'Continue'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
