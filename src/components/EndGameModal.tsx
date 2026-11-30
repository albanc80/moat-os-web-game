import { useEffect, useMemo, useRef, useState } from 'react';
import { VERTICALS } from '../engine/config';
import { debriefFor } from '../engine/debrief';
import { computeScorecard } from '../engine/scorecard';
import { previousLessonKeys, useGameStore } from '../store/gameStore';
import { money } from './format';
import Modal from './Modal';
import RewindTimeline from './RewindTimeline';

const GRADE_COLOR: Record<string, string> = {
  'A+': 'text-emerald-300', A: 'text-emerald-300', B: 'text-cyan-300', C: 'text-amber-300', D: 'text-orange-300', F: 'text-rose-300',
};

function Bar({ label, value, weight, formula }: { label: string; value: number; weight: string; formula: string }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-slate-200">
          {label} <span className="text-xs text-slate-500">× {weight}</span>
        </span>
        <span className="num text-slate-100">{value.toFixed(1)}</span>
      </div>
      <div className="mt-1 h-2 rounded bg-slate-800" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <div className="h-full rounded bg-cyan-400" style={{ width: `${value}%` }} />
      </div>
      <div className="num mt-0.5 text-[11px] text-slate-500">{formula}</div>
    </div>
  );
}

/** One column of the debrief. The marker glyph is decorative; the heading carries the meaning. */
function DebriefList({ title, items, tone }: { title: string; items: string[]; tone: 'good' | 'learn' }) {
  const border = tone === 'good' ? 'border-emerald-500/40' : 'border-amber-500/40';
  const accent = tone === 'good' ? 'text-emerald-300' : 'text-amber-300';
  return (
    <div className={`rounded-md border bg-slate-950/60 p-3 ${border}`}>
      <h4 className={`mb-2 text-sm font-semibold ${accent}`}>{title}</h4>
      <ul className="space-y-1.5 text-sm text-slate-300">
        {items.map((text) => (
          <li key={text} className="flex gap-2">
            <span aria-hidden="true" className={accent}>{tone === 'good' ? '✓' : '→'}</span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function EndGameModal() {
  const game = useGameStore((s) => s.game)!;
  const startGame = useGameStore((s) => s.startGame);
  const quit = useGameStore((s) => s.quitGame);
  const card = useMemo(() => computeScorecard(game), [game]);
  const scorecards = useGameStore((s) => s.scorecards);
  // Same previous-run keys the store used when it saved this run, so the modal shows what was recorded.
  const debrief = useMemo(() => debriefFor(game, previousLessonKeys(scorecards, game.seed)), [game, scorecards]);
  const newRun = useRef<HTMLButtonElement>(null);
  // Focus the primary action without scrolling, so the dialog opens at the top on the grade and debrief.
  useEffect(() => newRun.current?.focus({ preventScroll: true }), []);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');

  const shareText = [
    `MOAT // OS — ${VERTICALS[card.vertical].name}`,
    `${card.grade} · ${card.title}`,
    `Composite ${card.composite.toFixed(1)} | Capital ${card.capital} · Moat ${card.moat} · Governance ${card.governance} · Org ${card.org}`,
    `Exit Q${card.quarter}: ARR ${money(card.arr)} · Valuation ${money(card.valuation)} · Incidents ${card.incidents}`,
  ].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied('ok');
    } catch {
      setCopied('fail');
    }
  };

  return (
    <Modal labelledBy="end-title" wide>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-slate-400">
            {card.outcome === 'BANKRUPTCY' ? `Bankrupt in Q${card.quarter}` : 'Q12 · Exit review'}
          </div>
          <h2 id="end-title" className="text-xl font-semibold text-slate-50">{card.title}</h2>
          <p className="num mt-1 text-sm text-slate-400">
            ARR {money(card.arr)} · Cash {money(card.cash)} · Valuation {money(card.valuation)} · {card.incidents} incidents
          </p>
        </div>
        <div className="text-center">
          <div className={`num text-6xl font-bold leading-none ${GRADE_COLOR[card.grade]}`} aria-label={`Grade ${card.grade}`}>{card.grade}</div>
          <div className="num mt-1 text-xs text-slate-400">composite {card.composite.toFixed(1)}</div>
        </div>
      </div>

      <section className="mt-5 grid gap-4 sm:grid-cols-2" aria-labelledby="debrief-title">
        <h3 id="debrief-title" className="sr-only">Run debrief</h3>
        <DebriefList title="What worked" items={debrief.strengths} tone="good" />
        <DebriefList
          title={card.outcome === 'BANKRUPTCY' ? 'Why the run ended, and what to try next' : 'What to try next run'}
          items={debrief.lessons.length ? debrief.lessons : ['You met every goal. Try another vertical, or chase a higher grade.']}
          tone="learn"
        />
      </section>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <Bar label="Capital Efficiency" weight="0.30" value={card.capital} formula={`GM ${game.grossMargin.toFixed(1)}×0.6 + cash/$30k`} />
        <Bar label="Moat Durability" weight="0.30" value={card.moat} formula={`Moat ${game.moatScore}×0.7 + Data ${game.dataReadiness}×0.3`} />
        <Bar label="Governance Resilience" weight="0.20" value={card.governance} formula={`Trust ${game.trustScore} − ${card.incidents} incidents×12`} />
        <Bar label="Org Alignment" weight="0.20" value={card.org} formula="50 + 10 × fewest nodes in any layer (20 if a layer is empty)" />
      </div>

      <section className="mt-5" aria-label="Shareable summary">
        <h3 className="mb-1 text-sm font-semibold text-slate-200">Shareable summary</h3>
        <pre className="num whitespace-pre-wrap rounded-md border border-slate-700 bg-slate-950 p-3 text-xs text-slate-300">{shareText}</pre>
        <button type="button" onClick={copy} className="mt-2 rounded border border-slate-600 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800">
          {copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed: select the text above' : 'Copy to clipboard'}
        </button>
      </section>

      <section className="mt-5" aria-label="Rewind and pivot">
        <h3 className="mb-1 text-sm font-semibold text-slate-200">Rewind &amp; Pivot</h3>
        <p className="mb-2 text-xs text-slate-400">Jump back to the start of any quarter and replay it with a different strategy.</p>
        <RewindTimeline />
      </section>

      <div className="mt-5 flex gap-2">
        <button type="button" ref={newRun} onClick={() => startGame(game.vertical)} className="flex-1 rounded-md bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400">
          New run · {VERTICALS[game.vertical].name}
        </button>
        <button type="button" onClick={quit} className="rounded-md border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">
          Change vertical
        </button>
      </div>
    </Modal>
  );
}
