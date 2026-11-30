import { useGameStore } from '../store/gameStore';
import { money, signed } from './format';
import Modal from './Modal';

export default function QuarterSummaryModal() {
  const game = useGameStore((s) => s.game)!;
  const next = useGameStore((s) => s.nextQuarter);
  const r = game.lastReport;
  if (!r) return null;
  const delta = (v: number) => (
    <span className={v > 0 ? 'text-emerald-300' : v < 0 ? 'text-rose-300' : 'text-slate-400'}>{signed(v)}</span>
  );

  return (
    <Modal labelledBy="summary-title">
      <h2 id="summary-title" className="text-lg font-semibold text-slate-50">
        Q{r.quarter} Board Report
      </h2>
      <p className="text-xs text-slate-400">FY{Math.ceil(r.quarter / 4)} · quarter {((r.quarter - 1) % 4) + 1}</p>

      <dl className="num mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <dt className="text-slate-400">Revenue</dt><dd className="text-right">{money(r.revenue)}</dd>
        <dt className="text-slate-400">Inference COGS</dt><dd className="text-right">-{money(r.cogsInference)}</dd>
        <dt className="text-slate-400">Fixed OpEx</dt><dd className="text-right">-{money(r.opexFixed)}</dd>
        <dt className="text-slate-400">HITL payroll</dt><dd className="text-right">-{money(r.opexHitl)}</dd>
        <dt className="font-semibold text-slate-200">Net cash flow</dt>
        <dd className={`text-right font-semibold ${r.deltas.cash < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{signed(r.deltas.cash, money)}</dd>
        <dt className="text-slate-400">ARR</dt>
        <dd className="text-right">
          {money(r.arrBefore)} → {money(r.arrAfter)} ({signed(r.growthRate * 100)}%)
        </dd>
        <dt className="text-slate-400">Gross margin</dt><dd className="text-right">{game.grossMargin.toFixed(1)}%</dd>
        <dt className="text-slate-400">Data / Trust / Moat</dt>
        <dd className="text-right">
          {delta(r.deltas.dataReadiness)} / {delta(r.deltas.trustScore)} / {delta(r.deltas.moatScore)}
        </dd>
      </dl>

      <section className="mt-4" aria-label="Incidents">
        {r.incidents.length ? (
          <ul className="space-y-1 rounded-md border border-rose-500/40 bg-rose-500/10 p-2 text-sm text-rose-200">
            {r.incidents.map((i, k) => <li key={k}>▲ {i}</li>)}
          </ul>
        ) : (
          <p className="text-sm text-emerald-300">● No service incidents this quarter.</p>
        )}
      </section>

      <button
        type="button"
        autoFocus
        onClick={next}
        className="mt-5 w-full rounded-md bg-cyan-500 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
      >
        Begin Q{r.quarter + 1}
      </button>
    </Modal>
  );
}
