import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface BaseProps {
  label?: string;
  error?: string;
  hint?: string;
}

const baseFieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none dark:border-slate-700 dark:bg-slateink-950 dark:text-slate-100 dark:placeholder:text-slate-500 disabled:opacity-60';

export function Input({
  label,
  error,
  hint,
  className = '',
  id,
  ...rest
}: BaseProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <input id={id} className={`${baseFieldClass} ${error ? 'border-rose-400 dark:border-rose-500' : ''} ${className}`} {...rest} />
      {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  hint,
  className = '',
  id,
  ...rest
}: BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <textarea id={id} className={`${baseFieldClass} ${error ? 'border-rose-400 dark:border-rose-500' : ''} ${className}`} {...rest} />
      {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

export function Select({
  label,
  error,
  hint,
  className = '',
  id,
  children,
  ...rest
}: BaseProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <select id={id} className={`${baseFieldClass} ${error ? 'border-rose-400 dark:border-rose-500' : ''} ${className}`} {...rest}>
        {children}
      </select>
      {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}
