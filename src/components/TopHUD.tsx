import { Play, Power, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CACHE_ROUTING_DISCOUNT, COMMODITIZATION_QUARTER, MOAT_DECAY_PER_QUARTER, TOTAL_QUARTERS, VERTICALS } from '../engine/config';
import { simulateQuarter, valuationOf } from '../engine/simulate';
import { useGameStore } from '../store/gameStore';
import type { GamePhase } from '../types/game';
import { money, signed } from './format';
import { setMuted, useMuted } from './sfx';
import Tip from './Tip';

const PHASE_LABEL: Record<GamePhase, string> = {
  ARCHITECT: 'Architect',
  EVENT: 'Executive Inbox',
  SIMULATING: 'Simulating…',
  SUMMARY: 'Quarter Report',
  GAME_OVER: 'Run Complete',
};

type Pop = { id: number; text: string; good: boolean };

/** Floating "+$$$" / "-Trust" popups whenever a counter's value changes within the same run. */
function useDeltaPops(value: number, runKey: number, format: (d: number) => string, minStep = 0.5): Pop[] {
  const prev = useRef({ value, runKey });
  const [pops, setPops] = useState<Pop[]>([]);
  useEffect(() => {
    const p = prev.current;
    prev.current = { value, runKey };
    if (p.runKey !== runKey) return; // new game: no popup storm
    const d = value - p.value;
    if (Math.abs(d) < minStep) return;
    const pop = { id: Date.now() + Math.random(), text: format(d), good: d > 0 };
    setPops((ps) => [...ps, pop]);
    const t = setTimeout(() => setPops((ps) => ps.filter((x) => x.id !== pop.id)), 1600);
    return () => clearTimeout(t);
  }, [value, runKey, format, minStep]);
  return pops;
}

function Pops({ pops }: { pops: Pop[] }) {
  return (
    <span className="pointer-events-none absolute right-1 top-full z-20 mt-5" aria-hidden>
      {pops.map((p) => (
        <span key={p.id} className={`delta-pop num absolute right-0 whitespace-nowrap text-xs font-bold ${p.good ? 'text-emerald-300' : 'text-rose-300'}`}>
          {p.text}
        </span>
      ))}
    </span>
  );
}

/** What each HUD number means and why it matters; shown on hover or keyboard focus. */
const TIPS = {
  cash: 'Money in the bank. Building costs cash, and every station has a quarterly OpEx. At $0 you are bankrupt and the run ends. "proj." is exactly what Simulate will do.',
  arr: 'Annual recurring revenue. Each quarter earns ARR / 4. Product stations grow it, faster with a higher Moat; incidents halve the growth of the affected station.',
  margin: `Gross margin: share of revenue left after inference (token) costs. A Semantic Cache cuts token costs ${Math.round((1 - CACHE_ROUTING_DISCOUNT) * 100)}%. Margin and cash make up your Capital score (30% of the grade).`,
  valuation: 'What investors would pay today: ARR x (4 + Moat/20 + Margin/25 + Trust/50).',
  data: 'Data Readiness (0-100). Clean data raises the quality AI stations receive; below 45 quality an unguarded model hallucinates. Feeds 30% of your Moat score.',
  trust: `Trust (0-100). Each incident costs 8-15 points (${Object.values(VERTICALS).filter((v) => v.incidentTrustFactor !== 1).map((v) => `${v.incidentTrustFactor}x in ${v.name}`).join(', ')}). Governance score = Trust - 12 per incident (20% of the grade).`,
  moat: `Moat (0-100). How hard you are to copy: it boosts ARR growth and valuation. From Q${COMMODITIZATION_QUARTER} competitors erode it by ${MOAT_DECAY_PER_QUARTER} per quarter.`,
  sprint: 'Engineering capacity this quarter. Building and dismantling spend points; Copilots add bonus points. Unspent points are lost at quarter end.',
};

function Counter({ label, value, sub, tone, pops, icon, tip }: { label: string; value: string; sub?: string; tone?: string; pops?: Pop[]; icon: ReactNode; tip: string }) {
  return (
    <Tip text={tip}>
    <div className="relative flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 shadow-inner">
      <span className="text-base" aria-hidden>{icon}</span>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
        <div className={`num text-base font-bold leading-tight ${tone ?? 'text-slate-50'}`}>{value}</div>
        {sub && <div className="num text-[10px] text-slate-400">{sub}</div>}
      </div>
      {pops && <Pops pops={pops} />}
    </div>
    </Tip>
  );
}

function Meter({ label, value, color, pops, tip }: { label: string; value: number; color: string; pops: Pop[]; tip: string }) {
  return (
    <Tip text={tip}>
    <div className="relative flex items-center gap-1.5">
      <span className="w-9 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</span>
      <div className="h-1.5 w-16 rounded-full bg-slate-800" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="num w-6 text-right text-[11px] font-bold text-slate-100">{Math.round(value)}</span>
      <Pops pops={pops} />
    </div>
    </Tip>
  );
}

const moneyDelta = (d: number) => signed(d, money);
const pointsDelta = (label: string) => (d: number) => `${signed(d)} ${label}`;
const dataDelta = pointsDelta('Data');
const trustDelta = pointsDelta('Trust');
const moatDelta = pointsDelta('Moat');

export default function TopHUD() {
  const game = useGameStore((s) => s.game)!;
  const simulate = useGameStore((s) => s.simulateQuarter);
  const quit = useGameStore((s) => s.quitGame);
  const muted = useMuted();

  // Exact projection: the engine is pure, so "what happens if I simulate now" is just a call.
  const projection = useMemo(() => (game.phase === 'ARCHITECT' ? simulateQuarter(game) : null), [game]);
  const valuation = valuationOf(game.arr, game.moatScore, game.grossMargin, game.trustScore);
  const report = projection?.lastReport;
  const margin = projection?.grossMargin ?? game.grossMargin;

  const run = game.seed;
  const cashPops = useDeltaPops(game.cash, run, moneyDelta, 1);
  const arrPops = useDeltaPops(game.arr, run, moneyDelta, 1);
  const dataPops = useDeltaPops(game.dataReadiness, run, dataDelta);
  const trustPops = useDeltaPops(game.trustScore, run, trustDelta);
  const moatPops = useDeltaPops(game.moatScore, run, moatDelta);

  const buttonLabel =
    game.phase === 'EVENT' ? 'Resolve inbox first' : game.phase === 'SIMULATING' ? 'Simulating…' : `Simulate Q${game.quarter}`;

  return (
    <header className="panel flex items-center gap-2.5 px-3 py-2">
      <div className="flex shrink-0 flex-col whitespace-nowrap pr-1">
        <span className="text-sm font-black tracking-[0.2em] text-cyan-300">MOAT // OS</span>
        <span className="num text-[11px] text-slate-400">
          Q{game.quarter}/{TOTAL_QUARTERS} · FY{Math.ceil(game.quarter / 4)} · {PHASE_LABEL[game.phase]}
        </span>
      </div>

      <Counter icon="💰" label="Cash" value={money(game.cash)} tone={game.cash < 300_000 ? 'text-rose-300' : 'text-emerald-200'} pops={cashPops} tip={TIPS.cash}
        sub={report ? `proj. ${signed(report.deltas.cash, money)}` : undefined} />
      <Counter icon="📈" label="ARR" value={money(game.arr)} pops={arrPops} tip={TIPS.arr}
        sub={report ? `proj. +${(report.growthRate * 100).toFixed(1)}%` : undefined} />
      <Counter icon="⚖️" label="Margin" value={`${margin.toFixed(1)}%`} tone={margin < 0 ? 'text-rose-300' : undefined} tip={TIPS.margin}
        sub={report ? `COGS ${money(report.cogsInference)}/q` : undefined} />
      <Counter icon="🏦" label="Valuation" value={money(valuation)} tone="text-violet-200" tip={TIPS.valuation} />

      <div className="flex flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
        <Meter label="Data" value={game.dataReadiness} color="bg-sky-400" pops={dataPops} tip={TIPS.data} />
        <Meter label="Trust" value={game.trustScore} color="bg-emerald-400" pops={trustPops} tip={TIPS.trust} />
        <Meter label="Moat" value={game.moatScore} color="bg-violet-400" pops={moatPops} tip={TIPS.moat} />
      </div>

      <Counter icon="⚡" label="Sprint" value={`${game.sprintPoints}/${game.maxSprintPoints}`} tone="text-amber-200" tip={TIPS.sprint} />

      <div className="ml-auto flex items-center gap-2">
        {report && report.incidents.length > 0 && (
          <span className="whitespace-nowrap rounded-full bg-rose-500/15 px-2 py-1 text-xs text-rose-300" title={report.incidents.join('\n')}>
            ▲ {report.incidents.length} incident{report.incidents.length > 1 ? 's' : ''} projected
          </span>
        )}
        <button
          type="button"
          onClick={simulate}
          disabled={game.phase !== 'ARCHITECT'}
          title="Run the quarter: revenue, costs, growth and incidents. Check the Goals tab for warnings first."
          className="flex items-center gap-2 whitespace-nowrap rounded-lg border-b-4 border-cyan-700 bg-cyan-400 px-4 py-2 text-sm font-black uppercase tracking-wide text-slate-950 shadow-lg hover:bg-cyan-300 active:translate-y-0.5 active:border-b-2 disabled:cursor-not-allowed disabled:border-slate-900 disabled:bg-slate-800 disabled:text-slate-300"
        >
          <Play size={16} aria-hidden /> {buttonLabel}
        </button>
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:text-slate-50"
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          aria-pressed={muted}
          title={muted ? 'Sound off' : 'Sound on'}
        >
          {muted ? <VolumeX size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Leave this run? Progress is saved until you start a new game.')) quit();
          }}
          className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-slate-100"
          aria-label="Back to start screen"
          title="Back to start screen"
        >
          <Power size={16} aria-hidden />
        </button>
      </div>
    </header>
  );
}
