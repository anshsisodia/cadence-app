import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  getStoredTokens,
  registerAuthFailureListener,
  setStoredTokens,
  unwrap,
} from '../api/client';
import type { IntegrationsStatus, User, UserProfile } from '../types';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  integrations: IntegrationsStatus;
  refreshUser: () => Promise<User | null>;
  refreshIntegrations: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (fullName: string, email: string, password: string) => Promise<User>;
  googleLogin: (idToken: string) => Promise<User>;
  logout: () => Promise<void>;
  updateLocalProfile: (patch: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function extractAuthPayload(payload: any): { user: User; accessToken?: string; refreshToken?: string } {
  const data = unwrap<any>(payload);
  const accessToken = data?.accessToken ?? data?.tokens?.accessToken;
  const refreshToken = data?.refreshToken ?? data?.tokens?.refreshToken;
  const user: User = data?.user ?? data;
  return { user, accessToken, refreshToken };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [integrations, setIntegrations] = useState<IntegrationsStatus>({});

  const applyUserTheme = useCallback(
    (u: User | null) => {
      const pref = u?.profile?.themePreference;
      if (pref === 'dark' || pref === 'light') {
        setTheme(pref);
      }
    },
    [setTheme],
  );

  const refreshIntegrations = useCallback(async () => {
    try {
      const res = await api.get<any>('/integrations/status', true);
      const data = unwrap<IntegrationsStatus>(res);
      if (data && typeof data === 'object') {
        setIntegrations(data);
      }
    } catch {
      // Non-fatal if API is temporarily down
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const tokens = getStoredTokens();
    if (!tokens?.accessToken && !tokens?.refreshToken) {
      setUser(null);
      return null;
    }
    try {
      const res = await api.get<any>('/auth/me');
      const data = unwrap<any>(res);
      const me: User = data?.user ?? data;
      setUser(me);
      applyUserTheme(me);
      return me;
    } catch {
      setStoredTokens(null);
      setUser(null);
      return null;
    }
  }, [applyUserTheme]);

  useEffect(() => {
    registerAuthFailureListener(() => {
      setStoredTokens(null);
      setUser(null);
    });
    return () => registerAuthFailureListener(null);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await Promise.all([refreshIntegrations(), refreshUser()]);
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [refreshIntegrations, refreshUser]);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const res = await api.post<any>('/auth/login', { email, password }, true);
      const { user: loggedIn, accessToken, refreshToken } = extractAuthPayload(res);
      if (accessToken || refreshToken) {
        setStoredTokens({ accessToken: accessToken ?? '', refreshToken: refreshToken ?? '' });
      }
      setUser(loggedIn);
      applyUserTheme(loggedIn);
      return loggedIn;
    },
    [applyUserTheme],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string): Promise<User> => {
      const res = await api.post<any>('/auth/register', { fullName, email, password }, true);
      const { user: created, accessToken, refreshToken } = extractAuthPayload(res);
      if (accessToken || refreshToken) {
        setStoredTokens({ accessToken: accessToken ?? '', refreshToken: refreshToken ?? '' });
      }
      setUser(created);
      applyUserTheme(created);
      return created;
    },
    [applyUserTheme],
  );

  const googleLogin = useCallback(
    async (idToken: string): Promise<User> => {
      const res = await api.post<any>('/auth/google', { idToken }, true);
      const { user: loggedIn, accessToken, refreshToken } = extractAuthPayload(res);
      if (accessToken || refreshToken) {
        setStoredTokens({ accessToken: accessToken ?? '', refreshToken: refreshToken ?? '' });
      }
      setUser(loggedIn);
      applyUserTheme(loggedIn);
      return loggedIn;
    },
    [applyUserTheme],
  );

  const logout = useCallback(async () => {
    const tokens = getStoredTokens();
    try {
      await api.post('/auth/logout', { refreshToken: tokens?.refreshToken });
    } catch {
      // Sign out cleanly even if server call fails
    }
    setStoredTokens(null);
    setUser(null);
  }, []);

  const updateLocalProfile = useCallback((patch: Partial<UserProfile>) => {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            profile: { ...prev.profile, ...patch },
          }
        : prev,
    );
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        integrations,
        refreshUser,
        refreshIntegrations,
        login,
        register,
        googleLogin,
        logout,
        updateLocalProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
