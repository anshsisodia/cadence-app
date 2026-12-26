import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Compass,
  Flame,
  Home,
  MessageSquare,
  ShieldCheck,
  User,
} from 'lucide-react';
import { api, unwrap } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { NavPage, NotificationItem } from '../types';
import { BrandLogo } from '../components/BrandLogo';
import { ThemeToggle } from '../components/ThemeToggle';
import { formatRelative } from '../utils/speech';

const PRIMARY_NAV: Array<{ id: NavPage; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tutor', label: 'AI Tutor', icon: MessageSquare },
  { id: 'learn', label: 'Learn', icon: BookOpen },
  { id: 'practice', label: 'Practice', icon: Compass },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({
  activePage,
  onNavigate,
  children,
}: {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = async () => {
    try {
      const res = await api.get<any>('/notifications');
      const data = unwrap<any>(res);
      const list = Array.isArray(data) ? data : data?.notifications ?? data?.items ?? [];
      setNotifications(list);
    } catch {
      // silent
    }
  };

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      );
    } catch {
      // ignore
    }
  };

  const isAdmin = user?.role === 'ADMIN';
  const streak = user?.profile?.currentStreak ?? 0;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slateink-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 shrink-0 sticky top-0 h-screen border-r border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slateink-900">
        <div className="h-16 px-5 flex items-center border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="rounded-lg focus:outline-none"
            aria-label="Cadence Home"
          >
            <BrandLogo size="md" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {PRIMARY_NAV.map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            return (
              <button
                key={id}
                id={`nav-${id}`}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 shadow-sm shadow-brand-500/5'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slateink-800 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}

          {isAdmin && (
            <div className="pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                id="nav-admin"
                type="button"
                onClick={() => onNavigate('admin')}
                aria-current={activePage === 'admin' ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  activePage === 'admin'
                    ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slateink-800 dark:hover:text-slate-100'
                }`}
              >
                <ShieldCheck className="h-[18px] w-[18px] shrink-0" />
                <span>Admin</span>
              </button>
            </div>
          )}
        </nav>

        {/* User footer chip */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="w-full flex items-center gap-3 rounded-xl p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slateink-800 transition-colors"
          >
            <div className="h-9 w-9 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300 flex items-center justify-center font-display font-bold text-sm shrink-0">
              {(user?.profile?.fullName || user?.email || 'U').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {user?.profile?.fullName || 'Learner'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Level {user?.profile?.currentLevel ?? 'B1'} · {user?.profile?.totalXp ?? 0} XP
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 md:px-6 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slateink-900/90">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <BrandLogo size="sm" />
            </div>
            <div className="hidden md:flex items-center gap-2">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white capitalize">
                {PRIMARY_NAV.find((n) => n.id === activePage)?.label ??
                  (activePage === 'admin' ? 'Admin Console' : activePage)}
              </h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="rounded-full bg-violet-50 border border-violet-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-700 dark:bg-violet-950/60 dark:border-violet-800 dark:text-violet-300"
                >
                  Admin
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Streak chip */}
            <div
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300"
              title="Daily speaking streak"
            >
              <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-600 dark:text-amber-400" />
              <span>{streak}d</span>
            </div>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications();
                }}
                aria-label="Notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slateink-900 dark:text-slate-300 dark:hover:bg-slateink-800"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slateink-900 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-sm font-display font-bold">Notifications</span>
                      <span className="text-xs text-slate-400">{unreadCount} unread</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">You&apos;re all caught up!</p>
                      ) : (
                        notifications.slice(0, 10).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => markRead(n.id)}
                            className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slateink-800 transition-colors ${
                              !n.isRead ? 'bg-brand-50/40 dark:bg-brand-900/15' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">{n.title}</p>
                              <span className="text-[10px] text-slate-400 shrink-0">{formatRelative(n.createdAt)}</span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{n.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300"
                aria-label="Admin Console"
              >
                <ShieldCheck className="h-4 w-4" />
              </button>
            )}

            <ThemeToggle />
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-5 md:px-6 md:py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (6 primary items) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-6 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slateink-900/95 pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile navigation"
      >
        {PRIMARY_NAV.map(({ id, label, icon: Icon }) => {
          const active = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1 text-[10px] font-semibold transition-colors ${
                active
                  ? 'text-brand-600 dark:text-brand-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="truncate max-w-full">{label.replace('AI ', '')}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
