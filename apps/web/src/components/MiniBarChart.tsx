interface BarDatum {
  label: string;
  value: number;
  sublabel?: string;
}

export function MiniBarChart({
  data,
  maxValue,
  unit = '',
  barColorClass = 'bg-brand-500',
  heightClass = 'h-36',
}: {
  data: BarDatum[];
  maxValue?: number;
  unit?: string;
  barColorClass?: string;
  heightClass?: string;
}) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-28 text-xs text-slate-400">
        No activity recorded yet.
      </div>
    );
  }

  const max = maxValue ?? Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="w-full">
      <div className={`flex items-end gap-2 ${heightClass} pt-4`}>
        {data.map((d, i) => {
          const pct = Math.max(d.value > 0 ? 8 : 2, Math.min(100, (d.value / max) * 100));
          return (
            <div key={`${d.label}-${i}`} className="flex-1 flex flex-col items-center gap-1.5 min-w-0 h-full justify-end">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                {d.value > 0 ? `${d.value}${unit}` : ''}
              </span>
              <div className="w-full max-w-[38px] flex-1 flex items-end bg-slate-100 dark:bg-slate-800/70 rounded-t-lg overflow-hidden">
                <div
                  className={`w-full rounded-t-lg transition-all duration-500 ${
                    d.value > 0 ? barColorClass : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                  style={{ height: `${pct}%` }}
                  title={`${d.label}: ${d.value}${unit}`}
                />
              </div>
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate max-w-full">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
