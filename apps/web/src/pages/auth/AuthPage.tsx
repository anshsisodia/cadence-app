import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Mail, Sparkles } from 'lucide-react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BrandLogo } from '../../components/BrandLogo';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input } from '../../components/Input';
import { IntegrationBanner } from '../../components/IntegrationBanner';
import { ThemeToggle } from '../../components/ThemeToggle';

type AuthTab = 'login' | 'register' | 'forgot' | 'reset';

export function AuthPage({ onSuccess }: { onSuccess?: () => void }) {
  const { login, register, integrations } = useAuth();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);

  const googleConfigured = Boolean(integrations.googleAuth?.configured);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (tab === 'login') {
        await login(email.trim(), password);
        pushToast({ title: 'Welcome back to Cadence!', variant: 'success' });
        onSuccess?.();
      } else if (tab === 'register') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setSubmitting(false);
          return;
        }
        await register(fullName.trim(), email.trim(), password);
        pushToast({ title: 'Account created! Let’s personalize your plan.', variant: 'success' });
        onSuccess?.();
      } else if (tab === 'forgot') {
        const res = await api.post<any>('/auth/forgot-password', { email: email.trim() }, true);
        const tokenHint = res?.resetToken ?? res?.data?.resetToken;
        setInfoMsg(
          tokenHint
            ? `Password reset initiated. Dev reset token: ${tokenHint}`
            : 'If an account matches that email, a reset link has been generated.',
        );
        if (tokenHint) {
          setResetToken(tokenHint);
          setTab('reset');
        }
      } else if (tab === 'reset') {
        await api.post('/auth/reset-password', { token: resetToken.trim(), password: newPassword }, true);
        setInfoMsg('Password updated! You can now sign in with your new password.');
        setTab('login');
        setPassword('');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not reach the server. Please make sure the API is running.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slateink-950 flex flex-col">
      <div className="flex items-center justify-between px-5 py-4 max-w-6xl w-full mx-auto">
        <BrandLogo size="md" />
        <ThemeToggle />
      </div>

      <div className="flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Hero Pitch */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:border-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <Sparkles className="h-3.5 w-3.5" /> Your 24/7 AI English Speaking Coach
            </div>
            <h1 className="text-4xl sm:text-5xl font-display font-bold leading-[1.08] text-slate-900 dark:text-white">
              Speak English with calm, measurable confidence.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
              Build real conversational fluency through guided AI voice &amp; text tutoring, grammar academies, SM-2 vocabulary drills, workplace roleplays, and honest performance analytics.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {[
                'Text & Voice AI Tutor studio',
                '10-category Grammar Academy',
                '13 real-life roleplay scenarios',
                'IELTS Parts 1–3 mock estimates',
                'Spaced-repetition vocab decks',
                'Mistake log & trend analytics',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="h-4 w-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6">
            <Card padding="lg" className="max-w-md w-full mx-auto shadow-lg border-slate-200/90 dark:border-slate-800">
              {/* Tabs */}
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1 mb-5 dark:bg-slateink-950" role="tablist">
                {(['login', 'register'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => {
                      setTab(t);
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className={`flex-1 rounded-lg py-2 text-xs font-bold transition-all ${
                      tab === t
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {t === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                ))}
              </div>

              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white mb-1">
                {tab === 'login'
                  ? 'Welcome back'
                  : tab === 'register'
                    ? 'Start speaking today'
                    : tab === 'forgot'
                      ? 'Reset your password'
                      : 'Choose a new password'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
                {tab === 'login'
                  ? 'Sign in to continue your streak and AI coaching sessions.'
                  : tab === 'register'
                    ? 'Create a free account to build your personalized roadmap.'
                    : tab === 'forgot'
                      ? 'Enter your email address to receive a password reset token.'
                      : 'Paste the reset token and enter a strong new password.'}
              </p>

              {error && (
                <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {error}
                </div>
              )}

              {infoMsg && (
                <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 break-words">
                  {infoMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {tab === 'register' && (
                  <Input
                    id="auth-name"
                    label="Full name"
                    placeholder="Alex Rivera"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                )}

                {tab !== 'reset' && (
                  <Input
                    id="auth-email"
                    type="email"
                    label="Email address"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                )}

                {(tab === 'login' || tab === 'register') && (
                  <Input
                    id="auth-password"
                    type="password"
                    label="Password"
                    placeholder={tab === 'register' ? 'At least 8 characters' : '••••••••'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    minLength={tab === 'register' ? 8 : 1}
                    required
                  />
                )}

                {tab === 'reset' && (
                  <>
                    <Input
                      id="auth-reset-token"
                      label="Reset token"
                      placeholder="Paste your reset token"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      required
                    />
                    <Input
                      id="auth-new-password"
                      type="password"
                      label="New password"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      required
                    />
                  </>
                )}

                <Button type="submit" fullWidth size="lg" loading={submitting}>
                  {tab === 'login'
                    ? 'Sign In'
                    : tab === 'register'
                      ? 'Create Free Account'
                      : tab === 'forgot'
                        ? 'Send Reset Token'
                        : 'Update Password'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              {/* Secondary links */}
              <div className="mt-3 flex items-center justify-between text-xs">
                {tab === 'login' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('forgot');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline dark:text-brand-400"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Forgot password?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('login');
                      setError(null);
                      setInfoMsg(null);
                    }}
                    className="font-semibold text-brand-700 hover:underline dark:text-brand-400"
                  >
                    Back to sign in
                  </button>
                )}
                {tab === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => setTab('reset')}
                    className="font-semibold text-slate-600 hover:underline dark:text-slate-400"
                  >
                    Have a token?
                  </button>
                )}
              </div>

              {/* Honest Google Auth section */}
              {(tab === 'login' || tab === 'register') && (
                <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <Button
                    variant="outline"
                    fullWidth
                    onClick={() => {
                      if (!googleConfigured) {
                        setShowGoogleSetup((v) => !v);
                        return;
                      }
                      pushToast({
                        title: 'Google Sign-In',
                        description: 'Provide a Google ID token via your OAuth widget to call /auth/google.',
                        variant: 'info',
                      });
                    }}
                  >
                    <Mail className="h-4 w-4" />
                    Continue with Google
                    {!googleConfigured && (
                      <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        Not configured
                      </span>
                    )}
                  </Button>

                  {showGoogleSetup && !googleConfigured && (
                    <IntegrationBanner
                      compact
                      provider="Google OAuth"
                      requiredEnv="GOOGLE_CLIENT_ID"
                      message="Google Sign-In is disabled because GOOGLE_CLIENT_ID is not set in apps/api/.env. Use email & password to sign in or register."
                    />
                  )}
                </div>
              )}

              {/* Transparent Local Testing Credentials Reference (DEV or Static Preview only) */}
              {(import.meta.env.DEV || import.meta.env.VITE_STATIC_MODE === 'true') && (
                <div className="mt-5 rounded-xl bg-slate-50 border border-slate-200/70 p-3 dark:bg-slateink-950 dark:border-slate-800">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {import.meta.env.VITE_STATIC_MODE === 'true'
                      ? 'GitHub Pages preview mode (data saved locally in your browser)'
                      : 'Local seeded test accounts (manual sign-in only)'}
                  </p>
                  <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    <p>Learner: learner@cadence.local / LearnerPass123!</p>
                    <p>Admin: admin@cadence.local / AdminChangeMe123!</p>
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
