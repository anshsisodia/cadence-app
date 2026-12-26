import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const { user, updateLocalProfile } = useAuth();

  const handleToggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (user) {
      updateLocalProfile({ themePreference: next });
      api.patch('/auth/profile', { themePreference: next }).catch(() => {});
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slateink-900 dark:text-slate-300 dark:hover:bg-slateink-800 dark:hover:text-white ${className}`}
    >
      {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
