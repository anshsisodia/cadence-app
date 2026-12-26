import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BookOpen,
  CreditCard,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateShort } from '../../utils/speech';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { LoadingState } from '../../components/LoadingState';

type AdminTab = 'overview' | 'users' | 'content' | 'subscriptions' | 'ai-usage' | 'errors';

export function AdminPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [vocab, setVocab] = useState<any[]>([]);
  const [roleplays, setRoleplays] = useState<any[]>([]);
  const [subs, setSubs] = useState<any[]>([]);
  const [aiUsage, setAiUsage] = useState<any[]>([]);
  const [errors, setErrors] = useState<any[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, uRes, cRes, vRes, rRes, sRes, aiRes, eRes] = await Promise.all([
        api.get<any>('/admin/overview'),
        api.get<any>('/admin/users'),
        api.get<any>('/admin/courses'),
        api.get<any>('/admin/vocabulary'),
        api.get<any>('/admin/roleplays'),
        api.get<any>('/admin/subscriptions'),
        api.get<any>('/admin/ai-usage'),
        api.get<any>('/admin/errors'),
      ]);
      setOverview(unwrap<any>(ovRes));
      setUsers(unwrap<any>(uRes)?.users ?? []);
      setCourses(unwrap<any>(cRes)?.courses ?? []);
      setVocab(unwrap<any>(vRes)?.words ?? unwrap<any>(vRes)?.vocabulary ?? []);
      setRoleplays(unwrap<any>(rRes)?.scenarios ?? unwrap<any>(rRes)?.roleplays ?? []);
      setSubs(unwrap<any>(sRes)?.subscriptions ?? []);
      setAiUsage(unwrap<any>(aiRes)?.logs ?? unwrap<any>(aiRes)?.usage ?? []);
      setErrors(unwrap<any>(eRes)?.errors ?? unwrap<any>(eRes)?.logs ?? []);
    } catch (err) {
      pushToast({
        title: 'Admin load failed',
        description: err instanceof ApiError ? err.message : 'Check ADMIN permissions.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (user?.role === 'ADMIN') loadAll();
  }, [user, loadAll]);

  if (user?.role !== 'ADMIN') {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-6 w-6 text-rose-500" />}
        title="Admin access required"
        description="This console is restricted to accounts with the ADMIN role."
      />
    );
  }

  const toggleUserActive = async (u: any) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { isActive: !u.isActive });
      pushToast({ title: 'User status updated', variant: 'success' });
      loadAll();
    } catch {
      pushToast({ title: 'Update failed', variant: 'error' });
    }
  };

  const toggleUserRole = async (u: any) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' });
      pushToast({ title: 'User role updated', variant: 'success' });
      loadAll();
    } catch {
      pushToast({ title: 'Role update failed', variant: 'error' });
    }
  };

  if (loading) return <LoadingState label="Loading Admin Console…" />;

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-violet-600" /> Admin Console
          </h1>
          <p className="text-sm text-slate-500">Manage users, curriculum, billing, AI usage, and system health.</p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAll}>Refresh</Button>
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slateink-800">
        {([
          ['overview', 'Overview', Activity],
          ['users', `Users (${users.length})`, Users],
          ['content', 'Curriculum', BookOpen],
          ['subscriptions', 'Subscriptions', CreditCard],
          ['ai-usage', 'AI Usage', Sparkles],
          ['errors', `Errors (${errors.length})`, AlertOctagon],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
              tab === id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slateink-950 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Users', val: overview?.totals?.users ?? users.length },
            { label: 'Published Courses', val: courses.length },
            { label: 'Speaking Sessions', val: overview?.totals?.sessions ?? 0 },
            { label: 'Open Errors', val: overview?.totals?.errorCount ?? errors.length },
          ].map((k) => (
            <Card key={k.label} padding="sm">
              <p className="text-xs font-semibold text-slate-500">{k.label}</p>
              <p className="text-3xl font-display font-bold mt-1">{k.val}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3.5">Email</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Joined</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3.5 font-semibold">{u.email}</td>
                  <td className="p-3.5"><Badge tone={u.role === 'ADMIN' ? 'violet' : 'slate'}>{u.role}</Badge></td>
                  <td className="p-3.5"><Badge tone={u.isActive ? 'emerald' : 'rose'}>{u.isActive ? 'Active' : 'Disabled'}</Badge></td>
                  <td className="p-3.5 text-slate-500">{formatDateShort(u.createdAt)}</td>
                  <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                    <Button size="sm" variant="outline" onClick={() => toggleUserRole(u)}>
                      Toggle Role
                    </Button>
                    <Button size="sm" variant={u.isActive ? 'danger' : 'primary'} onClick={() => toggleUserActive(u)}>
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'content' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card padding="sm">
            <h3 className="text-sm font-display font-bold mb-2">Courses ({courses.length})</h3>
            <div className="space-y-2 text-xs">
              {courses.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="truncate font-semibold">{c.title}</span>
                  <Badge tone="brand">{c.status}</Badge>
                </div>
              ))}
            </div>
          </Card>
          <Card padding="sm">
            <h3 className="text-sm font-display font-bold mb-2">Vocabulary ({vocab.length})</h3>
            <div className="space-y-2 text-xs max-h-72 overflow-y-auto">
              {vocab.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-semibold">{w.word}</span>
                  <Badge tone="sky">{w.difficulty}</Badge>
                </div>
              ))}
            </div>
          </Card>
          <Card padding="sm">
            <h3 className="text-sm font-display font-bold mb-2">Roleplays ({roleplays.length})</h3>
            <div className="space-y-2 text-xs max-h-72 overflow-y-auto">
              {roleplays.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="truncate font-semibold">{r.title}</span>
                  <Badge tone="slate">{r.difficulty}</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'subscriptions' && (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3.5">User</th>
                <th className="p-3.5">Plan</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Provider</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {subs.map((s) => (
                <tr key={s.id}>
                  <td className="p-3.5">{s.user?.email ?? s.userId}</td>
                  <td className="p-3.5"><Badge tone="brand">{s.planTier}</Badge></td>
                  <td className="p-3.5">{s.status}</td>
                  <td className="p-3.5 text-slate-500">{s.paymentProvider}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'ai-usage' && (
        <Card padding="sm">
          {aiUsage.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No AI usage logs recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {aiUsage.slice(0, 30).map((log, i) => (
                <div key={log.id ?? i} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="font-semibold">{log.operation} · {log.provider}</span>
                  <span className="text-slate-500">{log.tokensUsed ?? 0} tokens · {formatDateShort(log.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'errors' && (
        <Card padding="sm">
          {errors.length === 0 ? (
            <p className="text-xs text-emerald-600 py-6 text-center">No system errors logged — clean run!</p>
          ) : (
            <div className="space-y-2 text-xs">
              {errors.slice(0, 30).map((err, i) => (
                <div key={err.id ?? i} className="rounded-lg bg-rose-50 dark:bg-rose-950/30 p-3 border border-rose-200 dark:border-rose-900">
                  <p className="font-bold text-rose-800 dark:text-rose-300">
                    {err.severity} · {err.source}: {err.message}
                  </p>
                  <p className="text-slate-500 mt-0.5">{formatDateShort(err.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
