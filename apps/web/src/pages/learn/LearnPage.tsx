import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  Map,
  Mic,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type {
  Course,
  LessonDetail,
  PronunciationAttempt,
  SavedWord,
  VocabularyWord,
} from '../../types';
import {
  createSttSession,
  formatDateShort,
  hasSpeechRecognition,
  playTutorAudio,
  type SttSession,
} from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Input } from '../../components/Input';
import { IntegrationBanner } from '../../components/IntegrationBanner';
import { LoadingState } from '../../components/LoadingState';

type LearnTab = 'grammar' | 'vocab' | 'pronunciation' | 'roadmap';

const PRONUNCIATION_DRILLS = [
  { type: 'WORD' as const, text: 'Schedule' },
  { type: 'WORD' as const, text: 'Entrepreneur' },
  { type: 'WORD' as const, text: 'Colleague' },
  { type: 'WORD' as const, text: 'Comfortable' },
  { type: 'SENTENCE' as const, text: 'I would appreciate your feedback before Friday afternoon.' },
  { type: 'SENTENCE' as const, text: 'Could we align on the main priorities for this quarter?' },
];

export function LearnPage({
  initialTab = 'grammar',
  initialLessonId,
}: {
  initialTab?: LearnTab;
  initialLessonId?: string;
}) {
  const { user, integrations } = useAuth();
  const { pushToast } = useToast();
  const accent = user?.profile?.preferredAccent ?? 'US';

  const [tab, setTab] = useState<LearnTab>(initialTab);

  // Grammar state
  const [courses, setCourses] = useState<Course[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [activeLesson, setActiveLesson] = useState<LessonDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitResult, setSubmitResult] = useState<any>(null);
  const [submittingLesson, setSubmittingLesson] = useState(false);

  // Vocabulary state
  const [words, setWords] = useState<VocabularyWord[]>([]);
  const [savedWords, setSavedWords] = useState<SavedWord[]>([]);
  const [vocabSearch, setVocabSearch] = useState('');
  const [vocabSub, setVocabSub] = useState<'bank' | 'flashcards' | 'quiz'>('bank');
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);

  // Pronunciation state
  const [pronTarget, setPronTarget] = useState(PRONUNCIATION_DRILLS[0].text);
  const [pronType, setPronType] = useState<'WORD' | 'SENTENCE'>('WORD');
  const [pronRecognized, setPronRecognized] = useState('');
  const [pronRecording, setPronRecording] = useState(false);
  const [pronHistory, setPronHistory] = useState<PronunciationAttempt[]>([]);
  const [pronOnlyDiff, setPronOnlyDiff] = useState(false);
  const sttRef = useRef<SttSession | null>(null);

  // Roadmap state
  const [roadmap, setRoadmap] = useState<any>(null);
  const [regenLoading, setRegenLoading] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoadingCourses(true);
    try {
      const res = await api.get<any>('/learn/courses');
      const data = unwrap<any>(res);
      setCourses(data?.courses ?? (Array.isArray(data) ? data : []));
    } catch {
      pushToast({ title: 'Could not load courses', variant: 'error' });
    } finally {
      setLoadingCourses(false);
    }
  }, [pushToast]);

  const openLesson = useCallback(async (id: string) => {
    setSubmitResult(null);
    setAnswers({});
    try {
      const res = await api.get<any>(`/learn/lessons/${id}`);
      const data = unwrap<any>(res);
      setActiveLesson(data?.lesson ?? data);
    } catch (err) {
      pushToast({
        title: 'Could not open lesson',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  }, [pushToast]);

  const loadVocab = useCallback(async () => {
    try {
      const [allRes, savedRes] = await Promise.all([
        api.get<any>('/learn/vocabulary'),
        api.get<any>('/learn/vocabulary/saved'),
      ]);
      const allData = unwrap<any>(allRes);
      const savedData = unwrap<any>(savedRes);
      setWords(allData?.words ?? allData?.vocabulary ?? (Array.isArray(allData) ? allData : []));
      setSavedWords(savedData?.savedWords ?? savedData?.items ?? (Array.isArray(savedData) ? savedData : []));
    } catch {
      // silent
    }
  }, []);

  const loadPronHistory = useCallback(async () => {
    try {
      const res = await api.get<any>('/pronunciation/history');
      const data = unwrap<any>(res);
      setPronHistory(data?.attempts ?? data?.history ?? (Array.isArray(data) ? data : []));
    } catch {
      // silent
    }
  }, []);

  const loadRoadmap = useCallback(async () => {
    try {
      const res = await api.get<any>('/learn/roadmap');
      const data = unwrap<any>(res);
      setRoadmap(data?.learningPlan ?? data?.plan ?? data?.roadmap ?? data);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadCourses();
    loadVocab();
    loadPronHistory();
    loadRoadmap();
    if (initialLessonId) openLesson(initialLessonId);
    return () => sttRef.current?.stop();
  }, [loadCourses, loadVocab, loadPronHistory, loadRoadmap, openLesson, initialLessonId]);

  const handleSubmitLesson = async () => {
    if (!activeLesson) return;
    setSubmittingLesson(true);
    try {
      const res = await api.post<any>(`/learn/lessons/${activeLesson.id}/submit`, { answers });
      const data = unwrap<any>(res);
      setSubmitResult(data);
      pushToast({
        title: `Lesson graded: ${data?.score ?? 0}%`,
        description: data?.xpEarned ? `+${data.xpEarned} XP earned!` : undefined,
        variant: 'success',
      });
      loadCourses();
    } catch (err) {
      pushToast({
        title: 'Submit failed',
        description: err instanceof ApiError ? err.message : 'Please answer all questions.',
        variant: 'error',
      });
    } finally {
      setSubmittingLesson(false);
    }
  };

  const savedIdSet = useMemo(() => new Set(savedWords.map((s) => s.vocabularyId)), [savedWords]);
  const dailyWord = useMemo(() => words.find((w) => w.isDailyWord) ?? words[0], [words]);
  const filteredWords = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    if (!q) return words;
    return words.filter(
      (w) =>
        w.word.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q) ||
        w.category.toLowerCase().includes(q),
    );
  }, [words, vocabSearch]);

  const toggleSaveWord = async (w: VocabularyWord) => {
    try {
      if (savedIdSet.has(w.id)) {
        await api.delete(`/learn/vocabulary/${w.id}/save`);
        pushToast({ title: `Removed "${w.word}" from deck`, variant: 'info' });
      } else {
        await api.post(`/learn/vocabulary/${w.id}/save`, {});
        pushToast({ title: `Saved "${w.word}" to flashcards`, variant: 'success' });
      }
      loadVocab();
    } catch (err) {
      pushToast({
        title: 'Could not update word',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  };

  const handleReviewWord = async (quality: number) => {
    const current = savedWords[cardIndex];
    if (!current) return;
    try {
      await api.post(`/learn/vocabulary/${current.vocabularyId}/review`, { quality });
      setCardFlipped(false);
      setCardIndex((i) => (i + 1) % Math.max(1, savedWords.length));
      pushToast({ title: 'Review saved (SM-2 updated)', variant: 'success' });
      loadVocab();
    } catch {
      pushToast({ title: 'Review failed', variant: 'error' });
    }
  };

  const handlePronRecord = () => {
    if (pronRecording) {
      sttRef.current?.stop();
      setPronRecording(false);
      return;
    }
    if (!hasSpeechRecognition()) {
      pushToast({ title: 'Speech recognition unavailable — type what you heard below.', variant: 'info' });
      return;
    }
    setPronRecognized('');
    const stt = createSttSession({
      onTranscript: (finalT, interimT) => setPronRecognized(`${finalT} ${interimT}`.trim()),
      onEnd: () => setPronRecording(false),
    });
    sttRef.current = stt;
    if (stt.start()) setPronRecording(true);
  };

  const handlePronSubmit = async () => {
    if (!pronTarget.trim()) return;
    try {
      const res = await api.post<any>('/pronunciation/attempt', {
        targetText: pronTarget,
        recognizedText: pronRecognized || undefined,
        attemptType: pronType,
      });
      const data = unwrap<any>(res)?.attempt ?? unwrap<any>(res);
      pushToast({
        title: data?.phoneticAvailable
          ? `Phonetic score: ${data.accuracyScore}/100`
          : 'Attempt logged',
        description: data?.evaluationNote,
        variant: 'success',
      });
      loadPronHistory();
    } catch (err) {
      pushToast({
        title: 'Could not save attempt',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  };

  const handleRegenerateRoadmap = async () => {
    setRegenLoading(true);
    try {
      const res = await api.post<any>('/learn/roadmap/regenerate', {});
      const data = unwrap<any>(res);
      setRoadmap(data?.plan ?? data?.roadmap ?? data);
      pushToast({ title: 'Learning roadmap refreshed!', variant: 'success' });
    } catch {
      pushToast({ title: 'Could not regenerate roadmap', variant: 'error' });
    } finally {
      setRegenLoading(false);
    }
  };

  const displayedPronHistory = pronOnlyDiff ? pronHistory.filter((p) => p.isDifficult) : pronHistory;
  const quizWord = words[quizIndex % Math.max(1, words.length)];
  const quizOptions = useMemo(() => {
    if (!quizWord || words.length < 2) return [];
    const distractors = words.filter((w) => w.id !== quizWord.id).slice(0, 3);
    return [quizWord, ...distractors].sort((a, b) => a.word.localeCompare(b.word));
  }, [quizWord, words]);

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold">Learn</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Structured grammar lessons, SM-2 vocabulary, pronunciation drills, and your roadmap.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slateink-800">
          {([
            ['grammar', 'Grammar', BookOpen],
            ['vocab', 'Vocabulary', Sparkles],
            ['pronunciation', 'Pronunciation', Mic],
            ['roadmap', 'Roadmap', Map],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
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

      {/* GRAMMAR ACADEMY */}
      {tab === 'grammar' && (
        activeLesson ? (
          <Card className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <button
                  type="button"
                  onClick={() => setActiveLesson(null)}
                  className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-400 mb-2"
                >
                  ← Back to Grammar Academy
                </button>
                <h2 className="text-xl font-display font-bold">{activeLesson.title}</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{activeLesson.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="brand">{activeLesson.difficulty}</Badge>
                <Badge tone="amber">+{activeLesson.xpReward} XP</Badge>
              </div>
            </div>

            <div className="prose prose-sm dark:prose-invert max-w-none">
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {activeLesson.explanation}
              </p>
            </div>

            {Array.isArray(activeLesson.examples) && activeLesson.examples.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-display font-bold">Examples</h3>
                {activeLesson.examples.map((ex, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                    {ex.incorrect && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 line-through">✕ {ex.incorrect}</p>
                    )}
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">✓ {ex.correct}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{ex.note}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Exercises */}
            {Array.isArray(activeLesson.exercises) && activeLesson.exercises.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-display font-bold">Practice Quiz</h3>
                {activeLesson.exercises.map((ex, i) => (
                  <div key={ex.id} className="rounded-xl bg-slate-50 dark:bg-slateink-950 p-4 space-y-2.5 border border-slate-200/70 dark:border-slate-800">
                    <p className="text-sm font-semibold">
                      {i + 1}. {ex.question}
                    </p>
                    {Array.isArray(ex.options) && ex.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ex.options.map((opt) => {
                          const picked = answers[ex.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [ex.id]: opt }))}
                              className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                                picked
                                  ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200'
                                  : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slateink-900'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <Input
                        value={answers[ex.id] ?? ''}
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                        placeholder="Type your answer…"
                      />
                    )}
                  </div>
                ))}

                <Button loading={submittingLesson} onClick={handleSubmitLesson}>
                  Submit Quiz
                </Button>

                {submitResult && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30 p-4 space-y-2">
                    <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                      Score: {submitResult.score}% ({submitResult.correctCount ?? 0}/{submitResult.totalCount ?? activeLesson.exercises.length})
                    </p>
                    {Array.isArray(submitResult.results) &&
                      submitResult.results.map((r: any, idx: number) => (
                        <p key={idx} className="text-xs text-slate-700 dark:text-slate-300">
                          {r.correct ? '✓' : '✕'} Q{idx + 1}: {r.explanation ?? r.correctAnswer}
                        </p>
                      ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        ) : loadingCourses ? (
          <LoadingState label="Loading Grammar Academy…" />
        ) : courses.length === 0 ? (
          <EmptyState title="No published courses yet" description="Check back soon or ask an admin to publish lessons." />
        ) : (
          <div className="space-y-5">
            {courses.map((course) => (
              <Card key={course.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Badge tone="brand">{course.level}</Badge>
                      <Badge tone="slate">{course.category}</Badge>
                    </div>
                    <h2 className="text-lg font-display font-bold">{course.title}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{course.description}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {course.lessons.map((lesson) => {
                    const done = lesson.progress?.status === 'COMPLETED' || lesson.completed;
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => openLesson(lesson.id)}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-brand-400 hover:shadow-sm transition-all bg-slate-50/50 dark:bg-slateink-950/60"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <Badge tone={done ? 'emerald' : 'slate'}>
                            {done ? <><CheckCircle2 className="h-3 w-3" /> Done</> : lesson.difficulty}
                          </Badge>
                          <span className="text-[11px] font-semibold text-slate-400">{lesson.estimatedMinutes}m</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{lesson.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {lesson.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* VOCABULARY BUILDER */}
      {tab === 'vocab' && (
        <div className="space-y-4">
          {dailyWord && (
            <Card className="bg-gradient-to-br from-brand-50/80 to-white dark:from-brand-900/50 dark:to-slateink-900 border-brand-200 dark:border-brand-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Badge tone="brand">Daily Word</Badge>
                  <h2 className="text-2xl font-display font-bold mt-2">
                    {dailyWord.word}{' '}
                    {dailyWord.phoneticIpa && (
                      <span className="text-sm font-mono font-normal text-slate-500">{dailyWord.phoneticIpa}</span>
                    )}
                  </h2>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
                    <em>{dailyWord.partOfSpeech}</em> — {dailyWord.meaning}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 italic">
                    &ldquo;{dailyWord.example}&rdquo;
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => playTutorAudio(dailyWord.word, accent)}>
                    <Volume2 className="h-3.5 w-3.5" /> Listen
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => toggleSaveWord(dailyWord)}>
                    <Bookmark className="h-3.5 w-3.5" fill={savedIdSet.has(dailyWord.id) ? 'currentColor' : 'none'} />
                    {savedIdSet.has(dailyWord.id) ? 'Saved' : 'Save'}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slateink-800">
              {([
                ['bank', `Word Bank (${words.length})`],
                ['flashcards', `Flashcards (${savedWords.length})`],
                ['quiz', 'Quick Quiz'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVocabSub(id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    vocabSub === id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-950 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {vocabSub === 'bank' && (
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={vocabSearch}
                  onChange={(e) => setVocabSearch(e.target.value)}
                  placeholder="Search words…"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs dark:border-slate-700 dark:bg-slateink-900"
                />
              </div>
            )}
          </div>

          {vocabSub === 'bank' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredWords.map((w) => {
                const isSaved = savedIdSet.has(w.id);
                return (
                  <Card key={w.id} padding="sm" className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-base font-display font-bold">{w.word}</span>{' '}
                        {w.phoneticIpa && <span className="text-xs font-mono text-slate-400">{w.phoneticIpa}</span>}
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Badge tone="slate">{w.partOfSpeech}</Badge>
                          <Badge tone="sky">{w.difficulty}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => playTutorAudio(w.word, accent)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slateink-800"
                          aria-label={`Play ${w.word}`}
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSaveWord(w)}
                          className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slateink-800 ${isSaved ? 'text-brand-600' : 'text-slate-400'}`}
                          aria-label={isSaved ? 'Unsave word' : 'Save word'}
                        >
                          <Bookmark className="h-4 w-4" fill={isSaved ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{w.meaning}</p>
                    <p className="text-xs text-slate-500 italic">&ldquo;{w.example}&rdquo;</p>
                    {w.synonyms.length > 0 && (
                      <p className="text-[11px] text-slate-500">
                        <strong>Synonyms:</strong> {w.synonyms.join(', ')}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {vocabSub === 'flashcards' && (
            savedWords.length === 0 ? (
              <EmptyState
                title="Your flashcard deck is empty"
                description="Bookmark words from the Word Bank to practice SM-2 spaced repetition."
              />
            ) : (
              <div className="max-w-md mx-auto space-y-4">
                <button
                  type="button"
                  onClick={() => setCardFlipped((f) => !f)}
                  className="w-full min-h-[210px] rounded-2xl border-2 border-brand-200 bg-white p-6 text-center shadow-md transition-all hover:border-brand-400 dark:border-brand-800 dark:bg-slateink-900 flex flex-col items-center justify-center gap-2"
                >
                  <Badge tone="brand">
                    <RotateCw className="h-3 w-3" /> {cardFlipped ? 'Meaning' : 'Tap to reveal'}
                  </Badge>
                  {!cardFlipped ? (
                    <>
                      <h3 className="text-3xl font-display font-bold mt-2">
                        {savedWords[cardIndex % savedWords.length].vocabulary.word}
                      </h3>
                      <p className="text-xs font-mono text-slate-400">
                        {savedWords[cardIndex % savedWords.length].vocabulary.phoneticIpa}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold mt-2">
                        {savedWords[cardIndex % savedWords.length].vocabulary.meaning}
                      </p>
                      <p className="text-xs italic text-slate-500">
                        &ldquo;{savedWords[cardIndex % savedWords.length].vocabulary.example}&rdquo;
                      </p>
                    </>
                  )}
                </button>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { q: 1, label: 'Again', variant: 'danger' as const },
                    { q: 3, label: 'Hard', variant: 'outline' as const },
                    { q: 4, label: 'Good', variant: 'primary' as const },
                    { q: 5, label: 'Easy', variant: 'secondary' as const },
                  ].map((btn) => (
                    <Button key={btn.label} size="sm" variant={btn.variant} onClick={() => handleReviewWord(btn.q)}>
                      {btn.label}
                    </Button>
                  ))}
                </div>
              </div>
            )
          )}

          {vocabSub === 'quiz' && quizWord && (
            <Card className="max-w-lg mx-auto space-y-4">
              <Badge tone="sky">Vocabulary Quiz</Badge>
              <h3 className="text-lg font-display font-bold">
                What is the best meaning for &ldquo;{quizWord.word}&rdquo;?
              </h3>
              <div className="space-y-2">
                {quizOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setQuizFeedback(
                        opt.id === quizWord.id
                          ? 'Correct! Nice recall.'
                          : `Not quite — "${quizWord.word}" means: ${quizWord.meaning}`,
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-left text-xs font-medium hover:border-brand-400 transition-colors"
                  >
                    {opt.meaning}
                  </button>
                ))}
              </div>
              {quizFeedback && (
                <div className="flex items-center justify-between gap-2 pt-2">
                  <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">{quizFeedback}</p>
                  <Button
                    size="sm"
                    onClick={() => {
                      setQuizFeedback(null);
                      setQuizIndex((i) => i + 1);
                    }}
                  >
                    Next Word
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* PRONUNCIATION TRAINING */}
      {tab === 'pronunciation' && (
        <div className="space-y-4">
          {integrations.pronunciation && !integrations.pronunciation.configured && (
            <IntegrationBanner
              compact
              provider="Azure Speech Pronunciation"
              requiredEnv="AZURE_SPEECH_KEY, AZURE_SPEECH_REGION"
              message="Phoneme-level accuracy scoring requires Azure Speech. Attempts are still logged honestly using text comparison without fabricating phonetic scores."
            />
          )}

          <Card className="space-y-4">
            <h2 className="text-base font-display font-bold">Repeat-After-Me Drills</h2>
            <div className="flex flex-wrap gap-2">
              {PRONUNCIATION_DRILLS.map((d) => (
                <button
                  key={d.text}
                  type="button"
                  onClick={() => {
                    setPronTarget(d.text);
                    setPronType(d.type);
                    setPronRecognized('');
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                    pronTarget === d.text
                      ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {d.text.slice(0, 28)}{d.text.length > 28 ? '…' : ''}
                </button>
              ))}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slateink-950 p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
              <Badge tone="sky">{pronType}</Badge>
              <p className="text-xl font-display font-bold text-slate-900 dark:text-white">{pronTarget}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => playTutorAudio(pronTarget, accent)}>
                  <Volume2 className="h-4 w-4" /> Listen Model
                </Button>
                <Button variant={pronRecording ? 'danger' : 'primary'} size="sm" onClick={handlePronRecord}>
                  {pronRecording ? <><Square className="h-3.5 w-3.5 fill-current" /> Stop</> : <><Mic className="h-4 w-4" /> Record</>}
                </Button>
              </div>
              <Input
                value={pronRecognized}
                onChange={(e) => setPronRecognized(e.target.value)}
                placeholder="Recognized speech appears here (or type to test)…"
              />
              <Button size="sm" onClick={handlePronSubmit}>Log &amp; Evaluate Attempt</Button>
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-display font-bold">Attempt History</h3>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <input type="checkbox" checked={pronOnlyDiff} onChange={(e) => setPronOnlyDiff(e.target.checked)} />
                Difficult only
              </label>
            </div>
            {displayedPronHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No pronunciation attempts yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedPronHistory.map((p) => (
                  <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{p.targetText}</p>
                      <p className="text-slate-500">{p.evaluationNote} · {formatDateShort(p.createdAt)}</p>
                    </div>
                    <Badge tone={p.phoneticAvailable ? 'emerald' : 'amber'}>
                      {p.accuracyScore !== null ? `${p.accuracyScore}/100` : 'No phonetic score'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* LEARNING ROADMAP */}
      {tab === 'roadmap' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold">Personalized Learning Roadmap</h2>
            <Button variant="outline" size="sm" loading={regenLoading} onClick={handleRegenerateRoadmap}>
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate
            </Button>
          </div>

          {!roadmap ? (
            <EmptyState
              title="No active roadmap yet"
              description="Click Regenerate to generate daily, weekly, and monthly targets matched to your CEFR level."
              action={<Button onClick={handleRegenerateRoadmap} loading={regenLoading}>Generate Roadmap</Button>}
            />
          ) : (
            <Card className="space-y-5">
              <div>
                <Badge tone="brand">
                  Level {roadmap.level ?? user?.profile?.currentLevel}
                  {roadmap.dailyTargetMin ? ` · ${roadmap.dailyTargetMin} min/day` : ''}
                </Badge>
                <h3 className="text-xl font-display font-bold mt-2">{roadmap.title}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{roadmap.summary}</p>
                {Array.isArray(roadmap.focusAreas) && roadmap.focusAreas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {roadmap.focusAreas.map((area: string) => (
                      <Badge key={area} tone="slate">{area}</Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  Monthly Goals
                </h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                  {(Array.isArray(roadmap.monthlyGoals) ? roadmap.monthlyGoals : []).map((g: any, i: number) => (
                    <li
                      key={g.id ?? i}
                      className="rounded-lg bg-slate-50 dark:bg-slateink-950 border border-slate-200/70 dark:border-slate-800 px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <span>{typeof g === 'string' ? g : g.title ?? g.label ?? ''}</span>
                      {g?.metric && <Badge tone="sky">{g.metric}</Badge>}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                  Weekly Tasks &amp; Daily Routine
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(Array.isArray(roadmap.weeklyTasks) ? roadmap.weeklyTasks : []).map((w: any, i: number) => (
                    <div
                      key={w.week ?? i}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-display font-bold text-slate-900 dark:text-white">
                            {typeof w === 'string' ? w : `Week ${w.week ?? i + 1}: ${w.title ?? 'Practice Plan'}`}
                          </p>
                          {w?.focus && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">Focus: {w.focus}</p>
                          )}
                        </div>
                      </div>
                      {Array.isArray(w?.dailyRoutine) && (
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                          {w.dailyRoutine.map((d: any, di: number) => (
                            <li key={di} className="flex items-start justify-between gap-2">
                              <span>
                                <strong className="text-slate-900 dark:text-slate-100">{d.day}:</strong> {d.task}
                              </span>
                              <span className="text-[11px] text-slate-400 shrink-0">{d.minutes}m</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
