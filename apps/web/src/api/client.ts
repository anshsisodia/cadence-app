import type { AuthTokens, IntegrationErrorDetails } from '../types';

export const API_BASE = '/api/v1';
const ACCESS_TOKEN_KEY = 'cadence_access_token';
const REFRESH_TOKEN_KEY = 'cadence_refresh_token';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: IntegrationErrorDetails | Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: IntegrationErrorDetails | Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isIntegrationMissing(): boolean {
    return this.code === 'INTEGRATION_NOT_CONFIGURED' || this.status === 503;
  }
}

export function getStoredTokens(): AuthTokens | null {
  try {
    const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!accessToken && !refreshToken) return null;
    return {
      accessToken: accessToken ?? '',
      refreshToken: refreshToken ?? '',
    };
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens: AuthTokens | null): void {
  try {
    if (!tokens) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      return;
    }
    if (tokens.accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    if (tokens.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

type AuthFailureListener = () => void;
let onAuthFailure: AuthFailureListener | null = null;
export function registerAuthFailureListener(fn: AuthFailureListener | null): void {
  onAuthFailure = fn;
}

let inflightRefresh: Promise<string | null> | null = null;

async function attemptRefresh(): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    const tokens = getStoredTokens();
    if (!tokens?.refreshToken) return null;

    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });

      if (!res.ok) {
        setStoredTokens(null);
        return null;
      }

      const payload = await res.json();
      const data = payload?.data ?? payload;
      const newAccess: string | undefined = data?.accessToken ?? data?.tokens?.accessToken;
      const newRefresh: string =
        data?.refreshToken ?? data?.tokens?.refreshToken ?? tokens.refreshToken;

      if (!newAccess) {
        setStoredTokens(null);
        return null;
      }

      setStoredTokens({ accessToken: newAccess, refreshToken: newRefresh });
      return newAccess;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  isFormData?: boolean;
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const payload = await res.json();
    const err = payload?.error ?? payload;
    return new ApiError(
      res.status,
      typeof err?.code === 'string' ? err.code : `HTTP_${res.status}`,
      typeof err?.message === 'string' ? err.message : res.statusText || 'Request failed',
      err?.details,
    );
  } catch {
    return new ApiError(res.status, `HTTP_${res.status}`, res.statusText || 'Request failed');
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestOptions = {},
  isRetry = false,
): Promise<T> {
  if (import.meta.env.VITE_STATIC_MODE === 'true') {
    const { staticRequest } = await import('./staticAdapter');
    return staticRequest<T>(path, options);
  }

  const { method = 'GET', body, headers = {}, skipAuth = false, isFormData = false } = options;
  const tokens = getStoredTokens();

  const finalHeaders: Record<string, string> = { ...headers };
  if (!isFormData && body !== undefined && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }
  if (!skipAuth && tokens?.accessToken) {
    finalHeaders.Authorization = `Bearer ${tokens.accessToken}`;
  }

  const url = path.startsWith('http')
    ? path
    : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;

  const res = await fetch(url, {
    method,
    headers: finalHeaders,
    body:
      body === undefined
        ? undefined
        : isFormData
          ? (body as FormData)
          : JSON.stringify(body),
  });

  if (res.status === 401 && !skipAuth && !isRetry && !path.includes('/auth/refresh')) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      return apiRequest<T>(path, options, true);
    }
    onAuthFailure?.();
    throw await parseErrorResponse(res);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = await res.json();
    // Support APIs returning { data: ... } OR direct objects seamlessly
    return json as T;
  }

  return (await res.text()) as unknown as T;
}

export const api = {
  get: <T = any>(path: string, skipAuth = false) =>
    apiRequest<T>(path, { method: 'GET', skipAuth }),
  post: <T = any>(path: string, body?: unknown, skipAuth = false) =>
    apiRequest<T>(path, { method: 'POST', body, skipAuth }),
  patch: <T = any>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PATCH', body }),
  put: <T = any>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PUT', body }),
  delete: <T = any>(path: string) =>
    apiRequest<T>(path, { method: 'DELETE' }),
  upload: <T = any>(path: string, formData: FormData) =>
    apiRequest<T>(path, { method: 'POST', body: formData, isFormData: true }),
};

/**
 * Helper to fetch TTS audio blob safely (or throw ApiError on 503 INTEGRATION_NOT_CONFIGURED).
 */
export async function fetchTtsAudio(text: string, accent?: string): Promise<string> {
  if (import.meta.env.VITE_STATIC_MODE === 'true') {
    throw new ApiError(
      503,
      'INTEGRATION_NOT_CONFIGURED',
      'Server TTS is unavailable in GitHub Pages static preview; using device speech synthesis.',
      { provider: 'OpenAI TTS', requiredEnv: 'OPENAI_API_KEY' },
    );
  }
  const tokens = getStoredTokens();
  const res = await fetch(`${API_BASE}/tutor/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
    },
    body: JSON.stringify({ text, accent }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = await res.json();
    const url = json?.audioUrl ?? json?.data?.audioUrl ?? json?.url;
    if (url) return url;
    throw new ApiError(500, 'INVALID_TTS_RESPONSE', 'TTS response did not include audio');
  }

  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

/**
 * Safe helper to unwrap API responses whether wrapped in `{ data: ... }` or plain.
 */
export function unwrap<T>(payload: any): T {
  if (payload && typeof payload === 'object' && 'data' in payload && payload.data !== undefined) {
    return payload.data as T;
  }
  return payload as T;
}
