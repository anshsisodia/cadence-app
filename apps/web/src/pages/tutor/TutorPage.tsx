import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Plus,
  Send,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { Conversation, ConversationMessage, Difficulty, SpeechAssessment } from '../../types';
import {
  createSttSession,
  formatDuration,
  formatRelative,
  hasSpeechRecognition,
  playTutorAudio,
  stopDeviceSpeech,
  type SttSession,
} from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Input, Select, Textarea } from '../../components/Input';
import { IntegrationBanner } from '../../components/IntegrationBanner';
import { LoadingState } from '../../components/LoadingState';
import { Modal } from '../../components/Modal';
import { SpeechAssessmentCard } from '../../components/SpeechAssessmentCard';

export function TutorPage({
  initialTab = 'text',
  initialConversationId,
}: {
  initialTab?: 'text' | 'voice';
  initialConversationId?: string;
}) {
  const { user, integrations } = useAuth();
  const { pushToast } = useToast();
  const accent = user?.profile?.preferredAccent ?? 'US';

  const [tab, setTab] = useState<'text' | 'voice'>(initialTab);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingConv, setLoadingConv] = useState(false);

  // New chat modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newTopic, setNewTopic] = useState('Everyday Workplace Updates');
  const [newDifficulty, setNewDifficulty] = useState<Difficulty>('INTERMEDIATE');
  const [creating, setCreating] = useState(false);

  // Messaging state
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [aiError, setAiError] = useState<ApiError | null>(null);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const msgEndRef = useRef<HTMLDivElement | null>(null);

  // Voice Call Studio state
  const [callActive, setCallActive] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [callTopic, setCallTopic] = useState('Tell me about a project you are proud of');
  const [callSeconds, setCallSeconds] = useState(0);
  const [callStatus, setCallStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [callTranscript, setCallTranscript] = useState('');
  const [callInterim, setCallInterim] = useState('');
  const [callReport, setCallReport] = useState<SpeechAssessment | null>(null);
  const [callError, setCallError] = useState<ApiError | null>(null);
  const [analyzingCall, setAnalyzingCall] = useState(false);
  const sttRef = useRef<SttSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<any>('/tutor/conversations');
      const data = unwrap<any>(res);
      const list: Conversation[] = data?.conversations ?? (Array.isArray(data) ? data : []);
      setConversations(list);
      return list;
    } catch {
      return [];
    } finally {
      setLoadingList(false);
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setLoadingConv(true);
    setSummaryData(null);
    setAiError(null);
    try {
      const res = await api.get<any>(`/tutor/conversations/${id}`);
      const data = unwrap<any>(res);
      const conv: Conversation = data?.conversation ?? data;
      setActiveConv(conv);
      setMessages(conv.messages ?? []);
    } catch (err) {
      pushToast({
        title: 'Could not open conversation',
        description: err instanceof ApiError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setLoadingConv(false);
    }
  }, [pushToast]);

  useEffect(() => {
    (async () => {
      const list = await loadConversations();
      if (initialConversationId) {
        await openConversation(initialConversationId);
      } else if (list.length > 0) {
        await openConversation(list[0].id);
      }
    })();
  }, [loadConversations, openConversation, initialConversationId]);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      sttRef.current?.stop();
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopDeviceSpeech();
    };
  }, []);

  const handleCreateConversation = async () => {
    if (!newTopic.trim()) return;
    setCreating(true);
    try {
      const res = await api.post<any>('/tutor/conversations', {
        title: newTopic.trim(),
        topic: newTopic.trim(),
        mode: 'TEXT',
        difficulty: newDifficulty,
      });
      const conv: Conversation = unwrap<any>(res)?.conversation ?? unwrap<any>(res);
      setConversations((prev) => [conv, ...prev]);
      setActiveConv(conv);
      setMessages(conv.messages ?? []);
      setSummaryData(null);
      setAiError(null);
      setNewChatOpen(false);
    } catch (err) {
      pushToast({
        title: 'Could not create conversation',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleSend = async () => {
    const content = draft.trim();
    if (!content) return;
    let conv = activeConv;
    if (!conv) {
      try {
        const res = await api.post<any>('/tutor/conversations', {
          title: 'Quick Chat',
          topic: 'General English Conversation',
          mode: 'TEXT',
          difficulty: 'INTERMEDIATE',
        });
        conv = unwrap<any>(res)?.conversation ?? unwrap<any>(res);
        if (!conv) return;
        setActiveConv(conv);
        setConversations((prev) => [conv!, ...prev]);
      } catch (err) {
        pushToast({
          title: 'Failed to start chat',
          description: err instanceof ApiError ? err.message : 'Try again.',
          variant: 'error',
        });
        return;
      }
    }

    setSending(true);
    setAiError(null);
    setDraft('');
    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempId, role: 'USER', content, createdAt: new Date().toISOString() },
    ]);

    try {
      const res = await api.post<any>(`/tutor/conversations/${conv.id}/messages`, { content });
      const data = unwrap<any>(res);
      const userMsg: ConversationMessage = data?.userMessage;
      const assistantMsg: ConversationMessage = data?.assistantMessage;
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        ...(userMsg ? [userMsg] : []),
        ...(assistantMsg ? [assistantMsg] : []),
      ]);
      loadConversations();
    } catch (err) {
      if (err instanceof ApiError && err.isIntegrationMissing) {
        setAiError(err);
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(content);
        pushToast({
          title: 'Message failed',
          description: err instanceof ApiError ? err.message : 'Could not send message.',
          variant: 'error',
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleRequestSummary = async () => {
    if (!activeConv) return;
    setSummaryLoading(true);
    setAiError(null);
    try {
      const res = await api.post<any>(`/tutor/conversations/${activeConv.id}/summary`, {});
      const data = unwrap<any>(res);
      setSummaryData(data?.feedback ?? data?.summary ?? data);
    } catch (err) {
      if (err instanceof ApiError && err.isIntegrationMissing) {
        setAiError(err);
      } else {
        pushToast({
          title: 'Could not generate summary',
          description: err instanceof ApiError ? err.message : 'Try again.',
          variant: 'error',
        });
      }
    } finally {
      setSummaryLoading(false);
    }
  };

  const handlePlayMessage = async (msg: ConversationMessage) => {
    if (playingMsgId === msg.id) {
      stopDeviceSpeech();
      setPlayingMsgId(null);
      return;
    }
    setPlayingMsgId(msg.id);
    const res = await playTutorAudio(msg.content, accent, () => setPlayingMsgId(null));
    if (res.source === 'browser-synthesis') {
      pushToast({
        title: 'Using device voice',
        description: 'Server TTS is unconfigured; playing via browser speech synthesis.',
        variant: 'info',
      });
    } else if (res.source === 'none') {
      setPlayingMsgId(null);
    }
  };

  // Voice Call controls
  const startVoiceCall = () => {
    setCallReport(null);
    setCallError(null);
    setCallTranscript('');
    setCallInterim('');
    setCallSeconds(0);
    setCallMuted(false);
    setCallActive(true);
    setCallStatus('listening');

    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);

    if (hasSpeechRecognition()) {
      const stt = createSttSession({
        onTranscript: (finalT, interimT) => {
          setCallTranscript(finalT);
          setCallInterim(interimT);
        },
        onError: (code) => {
          pushToast({
            title: 'Microphone issue',
            description: `Speech recognition error: ${code}. You can still edit the transcript below.`,
            variant: 'warning',
          });
        },
      });
      sttRef.current = stt;
      stt.start();
    } else {
      pushToast({
        title: 'Browser STT unavailable',
        description: 'Type or upload audio to analyze your speaking session.',
        variant: 'info',
      });
    }
  };

  const toggleMute = () => {
    if (!callActive) return;
    if (!callMuted) {
      sttRef.current?.stop();
      setCallMuted(true);
      setCallStatus('idle');
    } else {
      setCallMuted(false);
      setCallStatus('listening');
      sttRef.current?.start();
    }
  };

  const endVoiceCallAndAnalyze = async () => {
    sttRef.current?.stop();
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCallActive(false);
    setCallInterim('');
    setCallStatus('idle');

    const full = `${callTranscript} ${callInterim}`.trim();
    if (!full) {
      pushToast({
        title: 'No transcript captured',
        description: 'Speak into your mic or paste a transcript before analyzing.',
        variant: 'info',
      });
      return;
    }

    setAnalyzingCall(true);
    try {
      const duration = Math.max(5, callSeconds || Math.round((full.split(/\s+/).length / 130) * 60));
      const res = await api.post<any>('/speaking/analyze', {
        transcript: full,
        durationSeconds: duration,
        sessionType: 'TUTOR_CALL',
        topic: callTopic,
      });
      const data = unwrap<any>(res);
      const assessment: SpeechAssessment = data?.assessment ?? data?.session?.assessment;
      setCallReport(assessment ?? null);
      pushToast({ title: 'Speaking report ready!', variant: 'success' });
    } catch (err) {
      if (err instanceof ApiError && err.isIntegrationMissing) {
        setCallError(err);
      } else {
        pushToast({
          title: 'Analysis failed',
          description: err instanceof ApiError ? err.message : 'Please try again.',
          variant: 'error',
        });
      }
    } finally {
      setAnalyzingCall(false);
    }
  };

  const handleWhisperUpload = async (file?: File) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('audio', file);
    setCallError(null);
    try {
      const res = await api.upload<any>('/tutor/stt', fd);
      const text = unwrap<any>(res)?.transcript ?? unwrap<any>(res)?.text ?? '';
      if (text) {
        setCallTranscript((prev) => (prev ? `${prev} ${text}` : text));
        pushToast({ title: 'Audio transcribed via Whisper!', variant: 'success' });
      }
    } catch (err) {
      if (err instanceof ApiError && err.isIntegrationMissing) {
        setCallError(err);
      } else {
        pushToast({
          title: 'Transcription failed',
          description: err instanceof ApiError ? err.message : 'Check audio file format.',
          variant: 'error',
        });
      }
    }
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="scroll-mt-20">
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            AI Speaking Tutor
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Natural conversations with gentle coaching, voice playback, and detailed speech reports.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slateink-800 self-start" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'text'}
            onClick={() => setTab('text')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              tab === 'text'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" /> Text Tutor
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'voice'}
            onClick={() => setTab('voice')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
              tab === 'voice'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Phone className="h-3.5 w-3.5" /> Voice Call Studio
          </button>
        </div>
      </div>

      {/* Honest banner if OpenAI unconfigured */}
      {integrations.openai && !integrations.openai.configured && (
        <IntegrationBanner
          compact
          provider="OpenAI AI Tutor"
          requiredEnv="OPENAI_API_KEY"
          message="Live AI replies and summaries require OPENAI_API_KEY. Your messages are still saved, and Voice Call transcript analysis works deterministically offline."
        />
      )}

      {tab === 'text' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Conversation History Sidebar */}
          <Card padding="sm" className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-bold">Conversations</h2>
              <Button size="sm" onClick={() => setNewChatOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> New
              </Button>
            </div>

            {loadingList ? (
              <LoadingState label="Loading chats…" className="py-6" />
            ) : conversations.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Start your first conversation with Cadence.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {conversations.map((c) => {
                  const selected = activeConv?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openConversation(c.id)}
                      className={`w-full text-left rounded-xl p-3 border transition-all ${
                        selected
                          ? 'border-brand-300 bg-brand-50/70 dark:border-brand-700 dark:bg-brand-900/25'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slateink-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {c.title}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatRelative(c.updatedAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <Badge tone="slate">{c.mode}</Badge>
                        <span className="text-[10px] text-slate-500">{c.messageCount} msgs</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Chat Thread */}
          <Card padding="none" className="lg:col-span-8 flex flex-col min-h-[540px] max-h-[680px]">
            {/* Thread Header */}
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-display font-bold truncate">
                  {activeConv ? activeConv.title : 'New English Conversation'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeConv ? `${activeConv.topic} · ${activeConv.difficulty}` : 'Send a message to begin'}
                </p>
              </div>
              {activeConv && messages.length > 0 && (
                <Button variant="outline" size="sm" loading={summaryLoading} onClick={handleRequestSummary}>
                  <FileText className="h-3.5 w-3.5" /> Summary &amp; Feedback
                </Button>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {loadingConv ? (
                <LoadingState label="Opening conversation…" />
              ) : messages.length === 0 ? (
                <EmptyState
                  icon={<Sparkles className="h-6 w-6 text-brand-600" />}
                  title="Say hello to Cadence"
                  description="Introduce your topic or practice a tricky sentence. Cadence responds naturally and offers gentle tips."
                />
              ) : (
                messages.map((m) => {
                  const isUser = m.role === 'USER';
                  return (
                    <div key={m.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          isUser
                            ? 'bg-brand-600 text-white rounded-br-sm'
                            : 'bg-slate-100 text-slate-900 dark:bg-slateink-800 dark:text-slate-100 rounded-bl-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.content}</p>
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => handlePlayMessage(m)}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline dark:text-brand-400"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            {playingMsgId === m.id ? 'Stop audio' : 'Play voice'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {aiError && <IntegrationBanner error={aiError} />}

              {summaryData && (
                <div className="rounded-2xl border border-brand-200 bg-brand-50/50 dark:border-brand-800 dark:bg-brand-900/20 p-4 space-y-2 text-xs">
                  <p className="font-display font-bold text-sm text-slate-900 dark:text-white">
                    Post-Conversation Summary
                  </p>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {typeof summaryData === 'string' ? summaryData : summaryData.summary}
                  </p>
                  {Array.isArray(summaryData.strengths) && summaryData.strengths.length > 0 && (
                    <p className="text-emerald-700 dark:text-emerald-400">
                      <strong>Strengths:</strong> {summaryData.strengths.join(' · ')}
                    </p>
                  )}
                  {Array.isArray(summaryData.improvements) && summaryData.improvements.length > 0 && (
                    <p className="text-amber-700 dark:text-amber-400">
                      <strong>Try next:</strong> {summaryData.improvements.join(' · ')}
                    </p>
                  )}
                </div>
              )}

              <div ref={msgEndRef} />
            </div>

            {/* Composer */}
            <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 flex items-end gap-2">
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Write or practice a sentence in English…"
                className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slateink-950 dark:text-slate-100"
              />
              <Button loading={sending} disabled={!draft.trim()} onClick={handleSend} aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        /* VOICE CALL STUDIO */
        <div className="space-y-5">
          <Card className="bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 text-white border-slate-800 p-6 sm:p-8">
            <div className="max-w-xl mx-auto text-center space-y-5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Badge tone="brand">Voice Call Studio</Badge>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-0.5 text-xs font-mono font-bold">
                  {formatDuration(callSeconds)}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-0.5 text-xs font-semibold capitalize">
                  {callStatus === 'listening'
                    ? 'Listening…'
                    : callStatus === 'speaking'
                      ? 'AI Speaking'
                      : callStatus === 'thinking'
                        ? 'Thinking…'
                        : 'Ready'}
                </span>
              </div>

              {/* Topic input */}
              {!callActive && (
                <div className="max-w-md mx-auto">
                  <input
                    type="text"
                    value={callTopic}
                    onChange={(e) => setCallTopic(e.target.value)}
                    aria-label="Speaking call topic"
                    className="w-full rounded-xl bg-white/10 border border-white/15 px-4 py-2 text-center text-sm text-white placeholder:text-white/50 focus:border-brand-400 focus:outline-none"
                  />
                </div>
              )}

              {/* Pulsing Orb */}
              <div className="py-4 flex flex-col items-center justify-center gap-4">
                <div
                  className={`h-28 w-28 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center shadow-2xl ${
                    callActive && !callMuted
                      ? 'animate-orb-listening'
                      : callStatus === 'speaking'
                        ? 'animate-orb-speaking'
                        : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 h-10" aria-hidden="true">
                    {['animate-wave-1', 'animate-wave-2', 'animate-wave-3', 'animate-wave-4', 'animate-wave-5'].map((cls, i) => (
                      <span
                        key={i}
                        className={`w-1.5 rounded-full bg-white ${
                          callActive && !callMuted ? `${cls} h-9` : 'h-3 opacity-70'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-white/70">
                  {hasSpeechRecognition()
                    ? 'Browser Web Speech STT captures your words live — or upload audio for Whisper.'
                    : 'Live browser dictation unavailable. Type or upload audio below.'}
                </p>
              </div>

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {!callActive ? (
                  <Button size="lg" onClick={startVoiceCall}>
                    <Phone className="h-4 w-4" /> Start Call
                  </Button>
                ) : (
                  <>
                    <Button variant="outline" size="lg" onClick={toggleMute} className="!bg-white/10 !border-white/20 !text-white hover:!bg-white/20">
                      {callMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      {callMuted ? 'Unmute' : 'Mute'}
                    </Button>
                    <Button variant="danger" size="lg" loading={analyzingCall} onClick={endVoiceCallAndAnalyze}>
                      <PhoneOff className="h-4 w-4" /> End Call &amp; Analyze
                    </Button>
                  </>
                )}

                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => handleWhisperUpload(e.target.files?.[0])}
                />
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => audioInputRef.current?.click()}
                  className="!bg-white/10 !border-white/20 !text-white hover:!bg-white/20"
                >
                  <Upload className="h-4 w-4" /> Upload Audio (Whisper)
                </Button>
              </div>
            </div>
          </Card>

          {callError && <IntegrationBanner error={callError} />}

          {/* Live editable transcript */}
          <Card>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-display font-bold">Live Call Transcript</h2>
              <span className="text-xs text-slate-400">
                {callTranscript.trim().split(/\s+/).filter(Boolean).length} words
              </span>
            </div>
            <Textarea
              rows={4}
              value={callInterim ? `${callTranscript} ${callInterim}`.trim() : callTranscript}
              onChange={(e) => {
                setCallTranscript(e.target.value);
                setCallInterim('');
              }}
              placeholder="Your spoken words appear here live. You can also type or edit before analyzing."
            />
            {!callActive && callTranscript.trim() && (
              <div className="mt-3 flex justify-end">
                <Button loading={analyzingCall} onClick={endVoiceCallAndAnalyze}>
                  <Sparkles className="h-4 w-4" /> Generate Speaking Report
                </Button>
              </div>
            )}
          </Card>

          {callReport && <SpeechAssessmentCard assessment={callReport} title="Voice Call Performance Report" />}
        </div>
      )}

      {/* New Chat Modal */}
      <Modal open={newChatOpen} onClose={() => setNewChatOpen(false)} title="Start a new conversation">
        <div className="space-y-4">
          <Input
            id="new-chat-topic"
            label="Conversation topic"
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="e.g., Preparing for a product design interview"
          />
          <Select
            id="new-chat-diff"
            label="Difficulty"
            value={newDifficulty}
            onChange={(e) => setNewDifficulty(e.target.value as Difficulty)}
          >
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setNewChatOpen(false)}>Cancel</Button>
            <Button loading={creating} onClick={handleCreateConversation}>Start Chat</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
