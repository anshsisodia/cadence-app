import { fetchTtsAudio } from '../api/client';

interface RecognitionAlt {
  transcript: string;
}

interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [idx: number]: RecognitionAlt;
}

interface RecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [idx: number]: RecognitionResult;
  };
}

interface RecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionCtor = new () => RecognitionInstance;

function getCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function hasSpeechRecognition(): boolean {
  return getCtor() !== null;
}

export function hasSpeechSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopDeviceSpeech(): void {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // ignore
  }
}

export function speakWithDevice(
  text: string,
  accent = 'US',
  onEnd?: () => void,
): boolean {
  if (!hasSpeechSynthesis() || !text.trim()) {
    onEnd?.();
    return false;
  }
  try {
    stopDeviceSpeech();
    const u = new SpeechSynthesisUtterance(text);
    u.lang =
      accent === 'UK'
        ? 'en-GB'
        : accent === 'AUSTRALIAN'
          ? 'en-AU'
          : accent === 'INDIAN'
            ? 'en-IN'
            : accent === 'CANADIAN'
              ? 'en-CA'
              : 'en-US';
    u.rate = 0.96;
    u.onend = () => onEnd?.();
    u.onerror = () => onEnd?.();
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

/**
 * Plays text using backend /tutor/tts first; if unconfigured/unavailable, falls back honestly
 * to browser speechSynthesis and reports which source was used.
 */
export async function playTutorAudio(
  text: string,
  accent?: string,
  onEnd?: () => void,
): Promise<{ source: 'server-tts' | 'browser-synthesis' | 'none'; audioEl?: HTMLAudioElement }> {
  try {
    const audioUrl = await fetchTtsAudio(text, accent);
    const audio = new Audio(audioUrl);
    audio.onended = () => {
      if (audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
      onEnd?.();
    };
    audio.onerror = () => {
      if (audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
      onEnd?.();
    };
    await audio.play();
    return { source: 'server-tts', audioEl: audio };
  } catch {
    const ok = speakWithDevice(text, accent, onEnd);
    return { source: ok ? 'browser-synthesis' : 'none' };
  }
}

export interface SttSession {
  start: () => boolean;
  stop: () => void;
  getFinal: () => string;
}

export function createSttSession(opts: {
  onTranscript: (finalText: string, interimText: string) => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
  lang?: string;
}): SttSession {
  const Ctor = getCtor();
  let instance: RecognitionInstance | null = null;
  let active = false;
  let committed = '';
  let sessionMap = new Map<number, string>();

  const buildFinal = (): string => {
    const keys = [...sessionMap.keys()].sort((a, b) => a - b);
    let out = committed;
    for (const k of keys) {
      const piece = (sessionMap.get(k) ?? '').trim();
      if (!piece) continue;
      if (!out) out = piece;
      else if (!out.toLowerCase().endsWith(piece.toLowerCase())) out = `${out} ${piece}`;
    }
    return out.trim();
  };

  const spawn = (): boolean => {
    if (!Ctor) return false;
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = opts.lang ?? 'en-US';
      sessionMap = new Map();

      rec.onresult = (e) => {
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          const text = r?.[0]?.transcript ?? '';
          if (!text) continue;
          if (r.isFinal) sessionMap.set(i, text);
          else interim += `${text} `;
        }
        opts.onTranscript(buildFinal(), interim.trim());
      };

      rec.onerror = (e) => {
        const code = e.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
          active = false;
          opts.onError?.(code);
        }
      };

      rec.onend = () => {
        committed = buildFinal();
        sessionMap.clear();
        if (active) {
          window.setTimeout(() => {
            if (active) spawn();
          }, 120);
        } else {
          opts.onEnd?.();
        }
      };

      instance = rec;
      rec.start();
      return true;
    } catch {
      active = false;
      opts.onError?.('start-failed');
      return false;
    }
  };

  return {
    start: () => {
      if (!Ctor) {
        opts.onError?.('unsupported');
        return false;
      }
      committed = '';
      sessionMap.clear();
      active = true;
      return spawn();
    },
    stop: () => {
      active = false;
      committed = buildFinal();
      sessionMap.clear();
      if (instance) {
        try {
          instance.stop();
        } catch {
          // ignore
        }
        instance = null;
      }
    },
    getFinal: () => buildFinal(),
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRelative(iso?: string | null): string {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(diffSec) || diffSec < 45) return 'Just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return formatDateShort(iso);
}
