interface LineSeries {
  name: string;
  color: string;
  values: Array<{ label: string; value: number | null }>;
}

export function MiniLineChart({
  series,
  height = 176,
}: {
  series: LineSeries[];
  height?: number;
}) {
  const longest = series.reduce((acc, s) => Math.max(acc, s.values.length), 0);
  if (longest === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-slate-400">
        Complete a speaking session to see trends here.
      </div>
    );
  }

  const width = 460;
  const padL = 32;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const labels = series[0]?.values.map((v) => v.label) ?? [];

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[260px]" role="img" aria-label="Trend line chart">
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padT + (1 - tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth="1"
                strokeDasharray={tick === 0 ? undefined : '4 4'}
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                className="fill-slate-400"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = s.values
            .map((v, i) => {
              if (v.value === null || !Number.isFinite(v.value)) return null;
              const x = longest === 1 ? padL + plotW / 2 : padL + (i / (longest - 1)) * plotW;
              const y = padT + (1 - Math.max(0, Math.min(100, v.value)) / 100) * plotH;
              return { x, y, v: v.value, label: v.label };
            })
            .filter(Boolean) as Array<{ x: number; y: number; v: number; label: string }>;

          if (!pts.length) return null;
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

          return (
            <g key={s.name}>
              {pts.length > 1 && (
                <path d={d} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              )}
              {pts.map((p, idx) => (
                <circle key={`${s.name}-${idx}`} cx={p.x} cy={p.y} r="4" fill={s.color} stroke="#fff" strokeWidth="1.5">
                  <title>{`${s.name} (${p.label}): ${p.v}`}</title>
                </circle>
              ))}
            </g>
          );
        })}

        {labels.map((lbl, idx) => {
          if (labels.length > 8 && idx % 2 !== 0 && idx !== labels.length - 1) return null;
          const x = longest === 1 ? padL + plotW / 2 : padL + (idx / (longest - 1)) * plotW;
          return (
            <text
              key={`${lbl}-${idx}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fontSize="10"
              className="fill-slate-500 dark:fill-slate-400"
            >
              {lbl}
            </text>
          );
        })}
      </svg>

      {series.length > 1 && (
        <div className="flex flex-wrap items-center gap-4 mt-2 px-1">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
