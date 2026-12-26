export function BrandLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}) {
  const dim = size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-11 w-11 rounded-2xl' : 'h-9 w-9 rounded-xl';
  const textSize = size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`${dim} bg-gradient-to-br from-brand-500 to-brand-700 inline-flex items-center justify-center shadow-sm shadow-brand-600/25 shrink-0`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="h-[62%] w-[62%]" fill="none">
          <rect x="4" y="10" width="5" height="12" rx="2.5" fill="white" />
          <rect x="13.5" y="4" width="5" height="24" rx="2.5" fill="white" />
          <rect x="23" y="9" width="5" height="14" rx="2.5" fill="#ADEAD7" />
        </svg>
      </span>
      {showWordmark && (
        <span className={`${textSize} font-display font-bold tracking-tight text-slate-900 dark:text-white`}>
          Cadence
        </span>
      )}
    </span>
  );
}
