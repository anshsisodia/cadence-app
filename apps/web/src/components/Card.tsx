import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const PAD_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export function Card({
  children,
  padding = 'md',
  interactive = false,
  className = '',
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slateink-900 shadow-sm ${PAD_CLASSES[padding]} ${
        interactive
          ? 'transition-all duration-150 hover:border-brand-300 hover:shadow-md dark:hover:border-brand-700'
          : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
