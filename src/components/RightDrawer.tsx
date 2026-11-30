import { useEffect, useMemo, useState } from 'react';
import { VERTICALS } from '../engine/config';
import { optionBlocker } from '../engine/game';
import { criticalAlerts, goalsFor, hintsFor, type Hint } from '../engine/guidance';
import { computeScorecard } from '../engine/scorecard';
import { useGameStore } from '../store/gameStore';
import { HINT_STYLE, money } from './format';
import RewindTimeline from './RewindTimeline';
import Sparkline from './Sparkline';

type Tab = 'goals' | 'inbox' | 'telemetry' | 'timeline' | 'log';
const TABS: { id: Tab; label: string }[] = [
  { id: 'goals', label: 'Goals' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'telemetry', label: 'Telemetry' },
  { id: 'timeline', label: 'Rewind' },
  { id: 'log', label: 'Log' },
];

/** One message card per critical problem, so the Inbox warns before Simulate. */
function AlertCards({ alerts, quarter }: { alerts: Hint[]; quarter: number }) {
  return (
    <>
      {alerts.map((a, i) => (
        <article key={`${i}-${a.text}`} className="rounded-lg border border-rose-500/50 bg-slate-900 p-3" aria-labelledby={`alert-title-${i}`}>
          <div className="text-[11px] uppercase tracking-widest text-rose-300">Ops monitor · Q{quarter}</div>
          <h3 id={`alert-title-${i}`} className="mt-1 text-base font-semibold text-slate-50">
            <span aria-hidden>▲ </span>Critical alert
          </h3>
          <p className="mt-2 text-sm text-slate-300">{a.text}</p>
          <p className="mt-2 text-xs text-rose-200">Fix this before you press Simulate.</p>
        </article>
      ))}
    </>
  );
}

function Inbox({ alerts }: { alerts: Hint[] }) {
  const game = useGameStore((s) => s.game)!;
  const resolve = useGameStore((s) => s.resolveEvent);
  const event = game.activeEvents[0];
  if (!event) {
    return (
      <div className="space-y-3">
        <AlertCards alerts={alerts} quarter={game.quarter} />
        <p className="text-sm text-slate-400">
          No decisions waiting. Decisions arrive at the start of some quarters. See the Goals tab for what to do next.
        </p>
      </div>
    );
  }
  return (
    <article className="rounded-lg border border-amber-500/40 bg-slate-900 p-3" aria-labelledby="event-title">
      <div className="text-[11px] uppercase tracking-widest text-amber-300">
        {event.source}
        {game.activeEvents.length > 1 && ` · 1 of ${game.activeEvents.length}`}
      </div>
      <h3 id="event-title" className="mt-1 text-base font-semibold text-slate-50">
        {event.title}
      </h3>
      <p className="mt-2 text-sm text-slate-300">{event.body}</p>
      <div className="mt-3 space-y-2">
        {event.options.map((opt, i) => {
          const blocker = optionBlocker(game, i as 0 | 1);
          return (
            <button
              key={opt.label}
              type="button"
              disabled={!!blocker}
              onClick={() => resolve(i as 0 | 1)}
              className="block w-full rounded-md border border-slate-700 bg-slate-950 p-2 text-left hover:border-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="block text-sm font-semibold text-slate-100">{opt.label}</span>
              <span className="block text-xs text-slate-400">{opt.description}</span>
              <span className="num mt-1 block text-xs text-cyan-300">{opt.statDeltasText}</span>
              {blocker && <span className="mt-1 block text-xs text-rose-300">{blocker}</span>}
            </button>
          );
        })}
      </div>
    </article>
  );
}

/** How to raise each scorecard axis (SRD Section 7 weights). */
const AXES = [
  { key: 'capital', label: 'Capital', weight: '30%', how: 'gross margin + cash in the bank' },
  { key: 'moat', label: 'Moat', weight: '30%', how: 'Moat score + Data Readiness' },
  { key: 'governance', label: 'Governance', weight: '20%', how: 'Trust, minus 12 per incident' },
  { key: 'org', label: 'Org', weight: '20%', how: 'stations in all three layers' },
] as const;

function Goals() {
  const game = useGameStore((s) => s.game)!;
  const v = VERTICALS[game.vertical];
  const goals = useMemo(() => goalsFor(game), [game]);
  const hints = useMemo(() => hintsFor(game), [game]);
  const card = useMemo(() => computeScorecard(game), [game]);
  return (
    <div className="space-y-4 text-sm">
      <section aria-labelledby="objective-title">
        <h3 id="objective-title" className="text-[11px] font-semibold uppercase tracking-widest text-cyan-300">{v.name} objective</h3>
        <p className="mt-1 font-semibold text-slate-100">{v.objective}</p>
        <p className="mt-1 text-xs text-slate-400">{v.rule}</p>
      </section>

      <section aria-labelledby="goals-title">
        <h3 id="goals-title" className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Win targets</h3>
        <p className="text-[11px] text-slate-500">Judged at the IPO. ◐ means on track right now.</p>
        <ul className="mt-1 space-y-1">
          {goals.map((g) => (
            <li key={g.label} className="flex items-start gap-2">
              <span className={g.done ? 'text-emerald-300' : g.onTrack ? 'text-cyan-300' : 'text-slate-500'} aria-hidden>{g.done ? '✓' : g.onTrack ? '◐' : '○'}</span>
              <span className="flex-1 text-slate-300">
                {g.label}
                <span className="sr-only">{g.done ? ' (achieved)' : g.onTrack ? ' (on track)' : ' (not yet)'}</span>
              </span>
              <span className="num text-xs text-slate-400">{g.progress}</span>
            </li>
          ))}
        </ul>
      </section>

      {hints.length > 0 && (
        <section aria-labelledby="hints-title">
          <h3 id="hints-title" className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Next moves</h3>
          <ul className="mt-1 space-y-1.5">
            {hints.map((h) => {
              const st = HINT_STYLE[h.tone];
              return (
                <li key={h.text} className={`rounded-md border bg-slate-950 px-2 py-1.5 text-xs ${st.cls}`}>
                  <span className="font-semibold">{st.symbol} {st.label}:</span> <span className="text-slate-200">{h.text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="grade-title" className="rounded-md border border-slate-800 p-2">
        <h3 id="grade-title" className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">If you went public today</h3>
        <p className="mt-1">
          <span className="text-lg font-bold text-slate-50">{card.grade}</span>{' '}
          <span className="num text-slate-300">score {card.composite}</span>{' '}
          <span className="text-xs text-slate-400">· {card.title}</span>
        </p>
        <dl className="num mt-1 grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-0.5 text-xs">
          {AXES.map((a) => (
            <div key={a.key} className="contents">
              <dt className="text-slate-300">{a.label} <span className="text-slate-500">{a.weight}</span></dt>
              <dd className="font-sans text-slate-500">{a.how}</dd>
              <dd className="text-right text-slate-200">{Math.round(card[a.key])}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function Telemetry() {
  const history = useGameStore((s) => s.game!.history);
  const pick = (k: 'cash' | 'arr' | 'grossMargin' | 'valuation' | 'dataReadiness' | 'trustScore' | 'moatScore') => history.map((h) => h[k]);
  const pct = (v: number) => `${v.toFixed(1)}%`;
  const score = (v: number) => String(Math.round(v));
  return (
    <div className="space-y-2">
      <Sparkline label="ARR" values={pick('arr')} format={money} />
      <Sparkline label="Cash" values={pick('cash')} format={money} color="#34d399" />
      <Sparkline label="Gross margin" values={pick('grossMargin')} format={pct} color="#fbbf24" />
      <Sparkline label="Valuation" values={pick('valuation')} format={money} color="#a78bfa" />
      <div className="grid grid-cols-3 gap-2">
        <Sparkline label="Data" values={pick('dataReadiness')} format={score} color="#38bdf8" />
        <Sparkline label="Trust" values={pick('trustScore')} format={score} color="#34d399" />
        <Sparkline label="Moat" values={pick('moatScore')} format={score} color="#a78bfa" />
      </div>
    </div>
  );
}

function Log() {
  const game = useGameStore((s) => s.game)!;
  const r = game.lastReport;
  const rows = [...game.history].reverse().filter((h) => h.quarter > 0);
  return (
    <div className="space-y-3 text-xs">
      {r && (
        <section aria-label="Last quarter P&L" className="rounded-md border border-slate-800 p-2">
          <h3 className="mb-1 font-semibold text-slate-200">Q{r.quarter} P&amp;L</h3>
          <dl className="num grid grid-cols-2 gap-x-2 text-slate-300">
            <dt>Revenue</dt><dd className="text-right">{money(r.revenue)}</dd>
            <dt>Inference COGS</dt><dd className="text-right">-{money(r.cogsInference)}</dd>
            <dt>Fixed OpEx</dt><dd className="text-right">-{money(r.opexFixed)}</dd>
            <dt>HITL payroll</dt><dd className="text-right">-{money(r.opexHitl)}</dd>
            <dt className="font-semibold">Net cash</dt><dd className="text-right font-semibold">{money(r.deltas.cash)}</dd>
          </dl>
        </section>
      )}
      <ul className="space-y-1">
        {rows.map((h) => (
          <li key={h.quarter} className="rounded border border-slate-800 px-2 py-1">
            <span className="num font-semibold text-cyan-300">Q{h.quarter}</span>{' '}
            {h.incidents.length ? (
              h.incidents.map((i, k) => (
                <span key={k} className="block text-rose-300">▲ {i}</span>
              ))
            ) : (
              <span className="text-slate-400">No incidents.</span>
            )}
          </li>
        ))}
        {!rows.length && <li className="text-slate-400">No quarters simulated yet.</li>}
      </ul>
    </div>
  );
}

export default function RightDrawer() {
  const phase = useGameStore((s) => s.game!.phase);
  const pending = useGameStore((s) => s.game!.activeEvents.length);
  const game = useGameStore((s) => s.game)!;
  const alerts = useMemo(() => criticalAlerts(game), [game]); // computed once; the Inbox reuses it
  const [tab, setTab] = useState<Tab>(phase === 'EVENT' ? 'inbox' : 'goals');
  useEffect(() => {
    if (phase === 'EVENT') setTab('inbox');
    else if (phase === 'ARCHITECT') setTab((t) => (t === 'inbox' ? 'goals' : t)); // decision made: back to what to do next
  }, [phase]);

  return (
    <aside className="panel flex w-[340px] shrink-0 flex-col overflow-hidden" aria-label="Executive panel">
      <div role="tablist" aria-label="Executive panel" className="flex border-b border-slate-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`flex-1 px-2 py-2 text-xs font-semibold uppercase tracking-wide ${tab === t.id ? 'border-b-2 border-cyan-400 text-cyan-300' : 'text-slate-400 hover:text-slate-200'}`}
          >
            {t.label}
            {t.id === 'inbox' && pending > 0 && <span className="ml-1 rounded-full bg-amber-500 px-1.5 text-[10px] text-slate-950">{pending}</span>}
            {t.id === 'inbox' && pending === 0 && alerts.length > 0 && (
              <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-slate-950">
                {alerts.length}<span className="sr-only"> critical alert{alerts.length > 1 ? 's' : ''}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'goals' && <Goals />}
        {tab === 'inbox' && <Inbox alerts={alerts} />}
        {tab === 'telemetry' && <Telemetry />}
        {tab === 'timeline' && (
          <>
            <p className="mb-2 text-xs text-slate-400">Restore the start of any past quarter, including its inbox decision, and play a different strategy.</p>
            <RewindTimeline />
          </>
        )}
        {tab === 'log' && <Log />}
      </div>
    </aside>
  );
}
