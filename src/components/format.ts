import type { HintTone } from '../engine/guidance';
import type { NodeHealth, NodeLayer } from '../types/game';

export function money(v: number): string {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}k` : `$${Math.round(a)}`;
  return v < 0 ? `-${s}` : s;
}

export const signed = (v: number, fmt: (n: number) => string = (n) => String(Math.round(n * 10) / 10)) =>
  `${v >= 0 ? '+' : '-'}${fmt(Math.abs(v))}`;

export const LAYER_STYLE: Record<NodeLayer, { label: string; text: string; border: string; chip: string }> = {
  DATA: { label: 'Data', text: 'text-sky-300', border: 'border-sky-500/60', chip: 'bg-sky-500/15 text-sky-300' },
  AI_CONTROL: { label: 'AI / Control', text: 'text-violet-300', border: 'border-violet-500/60', chip: 'bg-violet-500/15 text-violet-300' },
  BUSINESS_PRODUCT: { label: 'Business', text: 'text-emerald-300', border: 'border-emerald-500/60', chip: 'bg-emerald-500/15 text-emerald-300' },
};

// Health is always shown as text + symbol, never colour alone.
export const HEALTH_STYLE: Record<NodeHealth, { label: string; symbol: string; chip: string; stroke: string; hint: string }> = {
  OPTIMAL: { label: 'Optimal', symbol: '●', chip: 'bg-emerald-500/15 text-emerald-300', stroke: '#34d399', hint: 'Running at full output.' },
  BOTTLENECKED: { label: 'Bottlenecked', symbol: '◐', chip: 'bg-amber-500/15 text-amber-300', stroke: '#fbbf24', hint: 'Missing its required input layer: produces only 20%.' },
  HALLUCINATING: { label: 'Hallucinating', symbol: '▲', chip: 'bg-rose-500/15 text-rose-300', stroke: '#fb7185', hint: 'Input quality below 45 with no guardrails upstream.' },
  COMMODITIZED: { label: 'Commoditized', symbol: '◇', chip: 'bg-slate-500/20 text-slate-300', stroke: '#94a3b8', hint: 'Thin wrapper after the Q5 lab release: growth cut to 25%. Connect a fine-tuned SLM or flywheel.' },
};

/** Text label + symbol, so tone never relies on colour alone. */
export const HINT_STYLE: Record<HintTone, { label: string; symbol: string; cls: string }> = {
  danger: { label: 'Fix now', symbol: '▲', cls: 'border-rose-500/50 text-rose-200' },
  warn: { label: 'Warning', symbol: '!', cls: 'border-amber-500/50 text-amber-200' },
  tip: { label: 'Tip', symbol: 'i', cls: 'border-sky-500/40 text-sky-200' },
  ok: { label: 'Ready', symbol: '✓', cls: 'border-emerald-500/40 text-emerald-200' },
};
