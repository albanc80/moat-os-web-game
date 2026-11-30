interface Props {
  label: string;
  values: number[];
  format: (v: number) => string;
  color?: string;
}

/** Inline SVG sparkline (no charting dependency needed for 13 points). */
export default function Sparkline({ label, values, format, color = '#22d3ee' }: Props) {
  const w = 280;
  const h = 44;
  // Auto-range so small quarter-on-quarter moves are visible; the dashed zero line appears only when crossed.
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) || 1;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${h - ((v - min) / span) * (h - 4) - 2}`).join(' ');
  const last = values[values.length - 1] ?? 0;
  const zeroY = h - ((0 - min) / span) * (h - 4) - 2;
  return (
    <figure className="rounded-md border border-slate-800 bg-slate-900/60 p-2">
      <figcaption className="flex items-baseline justify-between text-xs text-slate-400">
        <span>{label}</span>
        <span className="num text-sm text-slate-100">{format(last)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-1 h-11 w-full" role="img" aria-label={`${label} trend: ${values.map(format).join(', ')}`}>
        {min < 0 && max > 0 && <line x1="0" x2={w} y1={zeroY} y2={zeroY} stroke="#475569" strokeDasharray="3 3" />}
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}
