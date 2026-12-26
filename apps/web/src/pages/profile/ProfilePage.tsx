import { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  LogOut,
  Mic,
  Save,
  Sparkles,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import type { BillingInterval, BillingPlan, EnglishAccent, EnglishLevel, SubscriptionInfo } from '../../types';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Input, Select } from '../../components/Input';
import { IntegrationBanner } from '../../components/IntegrationBanner';

export function ProfilePage() {
  const { user, integrations, refreshUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState(user?.profile?.fullName ?? '');
  const [nativeLanguage, setNativeLanguage] = useState(user?.profile?.nativeLanguage ?? 'Hindi');
  const [timezone, setTimezone] = useState(user?.profile?.timezone ?? 'Asia/Kolkata');
  const [preferredAccent, setPreferredAccent] = useState<EnglishAccent>(user?.profile?.preferredAccent ?? 'NEUTRAL');
  const [currentLevel, setCurrentLevel] = useState<EnglishLevel>(user?.profile?.currentLevel ?? 'B1');
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState(user?.profile?.dailyTargetMinutes ?? 15);
  const [reminderEnabled, setReminderEnabled] = useState(user?.profile?.reminderEnabled ?? true);
  const [reminderTime, setReminderTime] = useState(user?.profile?.reminderTime ?? '20:00');
  const [saving, setSaving] = useState(false);

  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [sub, setSub] = useState<SubscriptionInfo | null>(null);
  const [billingError, setBillingError] = useState<ApiError | null>(null);
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [interval, setInterval] = useState<BillingInterval>('MONTHLY');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [freeAccessMode, setFreeAccessMode] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [pRes, sRes] = await Promise.all([
          api.get<any>('/billing/plans'),
          api.get<any>('/billing/subscription'),
        ]);
        const pData = unwrap<any>(pRes);
        const sData = unwrap<any>(sRes);
        setPlans(pData?.plans ?? (Array.isArray(pData) ? pData : []));
        setSub(sData?.subscription ?? sData);
        if (typeof pData?.freeAccessMode === 'boolean') {
          setFreeAccessMode(pData.freeAccessMode);
        } else if (typeof sData?.freeAccessMode === 'boolean') {
          setFreeAccessMode(sData.freeAccessMode);
        }
      } catch {
        // silent
      }
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch('/auth/profile', {
        fullName: fullName.trim(),
        nativeLanguage,
        timezone,
        preferredAccent,
        currentLevel,
        dailyTargetMinutes: Number(dailyTargetMinutes),
        reminderEnabled,
        reminderTime,
        themePreference: theme,
      });
      await refreshUser();
      pushToast({ title: 'Profile preferences saved!', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof ApiError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCheckMic = async () => {
    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
      stream?.getTracks().forEach((t) => t.stop());
      await api.patch('/auth/profile', { micPermissionGranted: true });
      pushToast({ title: 'Microphone access verified!', variant: 'success' });
    } catch {
      pushToast({
        title: 'Microphone blocked',
        description: 'Allow microphone permission in your browser settings to use Voice Call Studio.',
        variant: 'warning',
      });
    }
  };

  const handleCheckout = async (tier: 'PREMIUM') => {
    setCheckoutLoading(true);
    setBillingError(null);
    try {
      const res = await api.post<any>('/billing/checkout', {
        tier,
        interval,
        currency,
      });
      const data = unwrap<any>(res);
      if (data?.checkoutUrl) {
        let isSafe = false;
        try {
          const parsed = new URL(data.checkoutUrl);
          const isLocalDev =
            import.meta.env.DEV &&
            parsed.protocol === 'http:' &&
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
          isSafe = parsed.protocol === 'https:' || isLocalDev;
        } catch {
          isSafe = false;
        }
        if (isSafe) {
          window.location.href = data.checkoutUrl;
        } else {
          pushToast({
            title: 'Invalid checkout URL',
            description: 'The server returned an unsafe checkout redirect URL.',
            variant: 'error',
          });
        }
      } else {
        pushToast({
          title: 'Checkout initiated',
          description: 'Follow the payment provider instructions to complete billing.',
          variant: 'info',
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.isIntegrationMissing) {
        setBillingError(err);
      } else {
        pushToast({
          title: 'Checkout unavailable',
          description: err instanceof ApiError ? err.message : 'Try again.',
          variant: 'error',
        });
      }
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleCancel = async () => {
    try {
      await api.post('/billing/cancel', {});
      pushToast({ title: 'Subscription set to cancel at period end.', variant: 'info' });
      const sRes = await api.get<any>('/billing/subscription');
      setSub(unwrap<any>(sRes)?.subscription ?? unwrap<any>(sRes));
    } catch (err) {
      pushToast({
        title: 'Could not cancel subscription',
        description: err instanceof ApiError ? err.message : 'Try again.',
        variant: 'error',
      });
    }
  };

  const paymentsConfigured = Boolean(
    integrations.payments?.configured ||
      integrations.stripe?.configured ||
      integrations.razorpay?.configured,
  );

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold">Profile &amp; Settings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {user?.email} · Role: {user?.role}
          </p>
        </div>
        <Button variant="outline" onClick={logout}>
          <LogOut className="h-4 w-4" /> Sign Out
        </Button>
      </div>

      {/* Account Preferences */}
      <Card className="space-y-4">
        <h2 className="text-base font-display font-bold">Learning Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input label="Native language" value={nativeLanguage} onChange={(e) => setNativeLanguage(e.target.value)} />
          <Input label="Timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          <Select label="Preferred accent" value={preferredAccent} onChange={(e) => setPreferredAccent(e.target.value as EnglishAccent)}>
            {['NEUTRAL', 'US', 'UK', 'INDIAN', 'AUSTRALIAN', 'CANADIAN'].map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </Select>
          <Select label="Current CEFR level" value={currentLevel} onChange={(e) => setCurrentLevel(e.target.value as EnglishLevel)}>
            {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </Select>
          <Input
            type="number"
            min={5}
            max={180}
            label="Daily target (minutes)"
            value={dailyTargetMinutes}
            onChange={(e) => setDailyTargetMinutes(Number(e.target.value))}
          />
          <Select label="Appearance theme" value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}>
            <option value="light">Light mode</option>
            <option value="dark">Dark mode</option>
          </Select>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Daily reminder</label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(e) => setReminderEnabled(e.target.checked)}
                />
                Enabled
              </label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                disabled={!reminderEnabled}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slateink-950"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button loading={saving} onClick={handleSave}>
            <Save className="h-4 w-4" /> Save Changes
          </Button>
          <Button variant="outline" onClick={handleCheckMic}>
            <Mic className="h-4 w-4" /> Check Microphone
          </Button>
        </div>
      </Card>

      {/* Subscription & Billing */}
      <Card className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              Subscription &amp; Billing
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {freeAccessMode ? (
                <>Current plan: <strong>100% Free Edition</strong> — all features unlocked, no payment required.</>
              ) : (
                <>Current plan: <strong>{sub?.planTier ?? 'FREE'}</strong> ({sub?.status ?? 'ACTIVE'})</>
              )}
            </p>
          </div>
          {!freeAccessMode && (
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slateink-950 text-xs font-bold">
                {(['USD', 'INR'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCurrency(c)}
                    className={`px-2.5 py-1 rounded-md ${currency === c ? 'bg-white shadow-sm dark:bg-slateink-800' : 'text-slate-500'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slateink-950 text-xs font-bold">
                {(['MONTHLY', 'ANNUAL'] as const).map((i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setInterval(i)}
                    className={`px-2.5 py-1 rounded-md ${interval === i ? 'bg-white shadow-sm dark:bg-slateink-800' : 'text-slate-500'}`}
                  >
                    {i === 'MONTHLY' ? 'Monthly' : 'Annual'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {freeAccessMode ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-display font-bold text-emerald-900 dark:text-emerald-200">
                Everything is Unlocked — ₹0 / $0 Forever
              </h3>
              <Badge tone="emerald">Free Access Active</Badge>
            </div>
            <p className="text-sm text-emerald-800 dark:text-emerald-300">
              No credit card, no subscription, and no payment is required for any lesson, roleplay, IELTS mock, or coaching tool.
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-emerald-900 dark:text-emerald-200 pt-1">
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> All 10 Grammar Academy categories</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> All 13 Real-Life Roleplays</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> IELTS Parts 1, 2, 3 &amp; Full Mock</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> Speech Assessment &amp; Mistake Revision</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> Vocabulary Builder &amp; SM-2 Flashcards</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-emerald-600" /> 4-Week Personalized Learning Roadmap</li>
            </ul>
          </div>
        ) : (
          <>
            {!paymentsConfigured && !billingError && (
              <IntegrationBanner
                compact
                provider="Stripe / Razorpay Payments"
                requiredEnv="STRIPE_SECRET_KEY or RAZORPAY_KEY_ID"
                message="Billing checkout is not configured on this server. Cadence never fakes payment success."
              />
            )}

            {billingError && <IntegrationBanner error={billingError} />}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Free Tier */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-display font-bold">Free</h3>
                  {(sub?.planTier ?? 'FREE') === 'FREE' && <Badge tone="brand">Current Plan</Badge>}
                </div>
            <p className="text-3xl font-display font-bold">
              {currency === 'USD' ? '$0' : '₹0'} <span className="text-xs text-slate-400 font-normal">/ forever</span>
            </p>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              {['Core Grammar Academy lessons', 'Daily vocabulary & SM-2 flashcards', 'Deterministic speech analytics', 'Limited daily AI tutor messages'].map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-brand-500" />{f}</li>
              ))}
            </ul>
          </div>

          {/* Premium Tier */}
          <div className="rounded-2xl border-2 border-brand-500 bg-brand-50/40 dark:bg-brand-900/15 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-bold flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-brand-600" /> Premium
              </h3>
              {sub?.planTier === 'PREMIUM' && <Badge tone="emerald">Active</Badge>}
            </div>
            <p className="text-3xl font-display font-bold">
              {currency === 'USD'
                ? interval === 'MONTHLY' ? '$12' : '$96'
                : interval === 'MONTHLY' ? '₹499' : '₹3,999'}
              <span className="text-xs text-slate-500 font-normal">
                {' '}/ {interval === 'MONTHLY' ? 'month' : 'year'}
              </span>
            </p>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {(plans.find((p) => p.tier === 'PREMIUM')?.features ?? [
                'High daily AI Tutor & Voice Call limits',
                'All 13 roleplay scenarios unlocked',
                'Unlimited IELTS mock estimates',
                'Priority pronunciation coaching',
              ]).map((f) => (
                <li key={f} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-brand-600" />{f}</li>
              ))}
            </ul>
            {sub?.planTier === 'PREMIUM' ? (
              <Button variant="outline" size="sm" onClick={handleCancel}>
                Cancel Renewal
              </Button>
            ) : (
              <Button fullWidth loading={checkoutLoading} onClick={() => handleCheckout('PREMIUM')}>
                Upgrade to Premium
              </Button>
            )}
          </div>
        </div>
          </>
        )}
      </Card>
    </div>
  );
}
