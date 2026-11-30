import { getNodeDef } from '../data/nodeCatalog';
import { VERTICALS } from '../engine/config';
import { useGameStore } from '../store/gameStore';
import type { VerticalId } from '../types/game';
import { money } from './format';
import LandingScene from './LandingScene';
import { ROOM_TEX } from './roomTextures';
import { StationArt, STATION_VIEWBOX } from './StationSprites';

/** Each vertical is shown as the office it starts in: its wall and floor, plus its signature station. */
const VERTICAL_ART: Record<VerticalId, { wall: string; floor: string; station: string }> = {
  B2B_SAAS: { wall: 'wall-loft', floor: 'floor-product', station: 'biz_core_ai_feature' },
  FINTECH_HEALTH: { wall: 'wall-hq', floor: 'floor-ai', station: 'data_pii_vault' },
  INDUSTRIAL: { wall: 'wall-garage', floor: 'floor-data', station: 'data_etl_pipeline' },
  CONSUMER_AI: { wall: 'wall-garage', floor: 'floor-ai', station: 'biz_flywheel_product' },
  GOVTECH: { wall: 'wall-hq', floor: 'floor-data', station: 'ai_guardrails' },
  RETAIL_ECOM: { wall: 'wall-loft', floor: 'floor-product', station: 'data_vector_store' },
};

const RULES = [
  'Build nodes with cash and Sprint Points; wire Data → AI / Control → Business products.',
  'Bad data plus low human-in-the-loop means hallucinations and incidents. Guardrails and clean data cut risk.',
  'Every frontier API call costs tokens. A semantic cache cuts inference COGS by 55%.',
  'Hit $0 cash and the run ends. Rewind any past quarter to pivot.',
];

const GRADE_PARTS = [
  { weight: '30%', label: 'Capital', detail: 'gross margin and cash' },
  { weight: '30%', label: 'Moat', detail: 'Moat score and Data Readiness' },
  { weight: '20%', label: 'Governance', detail: 'Trust, minus 12 per incident' },
  { weight: '20%', label: 'Org', detail: 'stations in all three layers' },
];

function VerticalBanner({ id }: { id: VerticalId }) {
  const art = VERTICAL_ART[id];
  const wall = ROOM_TEX[art.wall];
  const floor = ROOM_TEX[art.floor];
  const def = getNodeDef(art.station);
  return (
    <div className="relative h-48 overflow-hidden rounded-t-xl bg-[#3f4652]" aria-hidden>
      {wall && <div className="absolute inset-x-0 top-0 h-32 bg-repeat-x" style={{ backgroundImage: `url(${wall})`, backgroundSize: 'auto 100%' }} />}
      <div
        className="absolute inset-x-0 bottom-0 h-16 border-t-4 border-slate-800 bg-[#B9824A]"
        style={floor ? { backgroundImage: `url(${floor})`, backgroundSize: '96px 96px' } : undefined}
      />
      <svg viewBox={STATION_VIEWBOX} className="absolute -bottom-2 left-1/2 h-48 -translate-x-1/2 drop-shadow-[0_6px_6px_rgba(15,23,42,0.35)]">
        <StationArt defId={def.id} layer={def.layer} />
      </svg>
    </div>
  );
}

export default function StartScreen() {
  const startGame = useGameStore((s) => s.startGame);
  const scorecards = useGameStore((s) => s.scorecards);

  return (
    <div className="navy-backdrop min-h-screen overflow-y-auto px-4 py-8 text-slate-100 sm:px-8">
      <div className="mx-auto max-w-6xl">
        {/* hero: the pitch beside a live corner of the office */}
        <header className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-500/40 bg-slate-950/50 px-3 py-1 text-xs font-semibold text-slate-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
              AI startup tycoon · 12 quarters to IPO
            </span>
            <h1 className="mt-4 whitespace-nowrap text-4xl font-black tracking-[0.18em] text-slate-50 sm:text-6xl">
              MOAT <span className="text-cyan-300">//</span> OS
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate-200">
              You are the founder of an AI-native startup. Over 12 quarters, wire data pipelines, AI controls and products on the canvas,
              balance token costs against human oversight, survive market shocks, and take the company to an IPO the VCs will grade.
            </p>
            <ul className="mt-5 grid max-w-xl gap-2 text-sm text-slate-300">
              {RULES.map((r) => (
                <li key={r} className="flex gap-2.5">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rotate-45 bg-cyan-400" aria-hidden />
                  {r}
                </li>
              ))}
            </ul>
            <a
              href="#verticals"
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-900 shadow-md transition-colors hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
            >
              Choose your vertical ↓
            </a>
          </div>
          <LandingScene />
        </header>

        {/* how you win: styled like the in-game HUD */}
        <section aria-labelledby="how-to-win" className="mt-10 rounded-2xl border border-slate-600/40 bg-slate-950/55 p-5 text-slate-300 shadow-lg">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="how-to-win" className="text-sm font-semibold uppercase tracking-widest text-cyan-300">How you win</h2>
            <p className="text-sm">
              Every run ends at the Q12 IPO, or earlier if cash hits $0. VCs grade the company out of 100;{' '}
              <strong className="text-slate-50">80+ is an A</strong>.
            </p>
          </div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {GRADE_PARTS.map((g) => (
              <li key={g.label} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{g.label}</span>
                  <span className="num text-lg font-bold text-cyan-300">{g.weight}</span>
                </div>
                <div className="mt-0.5 text-xs text-slate-300">{g.detail}</div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-400">Each vertical also sets its own targets. In game, the Goals tab tracks them and suggests your next move.</p>
        </section>

        <h2 id="verticals" className="mt-10 scroll-mt-6 text-sm font-semibold uppercase tracking-widest text-cyan-300">Choose your vertical</h2>
        <div className="mt-3 grid gap-5 md:grid-cols-3">
          {(Object.keys(VERTICALS) as VerticalId[]).map((id) => {
            const v = VERTICALS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => startGame(id)}
                className="group flex flex-col rounded-xl bg-[#0F172A] text-left shadow-lg ring-2 ring-transparent transition motion-safe:hover:-translate-y-1 hover:ring-cyan-400 focus-visible:outline-none focus-visible:ring-cyan-400"
              >
                <VerticalBanner id={id} />
                <div className="flex flex-1 flex-col p-4">
                  <div className="text-lg font-semibold text-slate-50">{v.name}</div>
                  <div className="mt-1 text-sm text-slate-400">{v.tagline}</div>
                  <div className="mt-3 text-[11px] font-semibold uppercase tracking-widest text-cyan-300">Objective</div>
                  <p className="mt-0.5 text-sm text-slate-100">{v.objective}</p>
                  <p className="mt-1 text-xs text-slate-400">{v.rule}</p>
                  <dl className="num mt-3 grid grid-cols-5 gap-1 text-center text-xs">
                    {[
                      ['Cash', money(v.cash)],
                      ['ARR', money(v.arr)],
                      ['Data', v.dataReadiness],
                      ['Trust', v.trustScore],
                      ['Moat', v.moatScore],
                    ].map(([k, val]) => (
                      <div key={k} className="rounded bg-slate-800/70 px-1 py-1.5">
                        <dt className="text-[10px] uppercase text-slate-400">{k}</dt>
                        <dd className="font-semibold text-slate-100">{val}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-4 text-sm font-semibold text-cyan-300 group-hover:text-cyan-200">Start run →</div>
                </div>
              </button>
            );
          })}
        </div>

        <section aria-labelledby="past-scorecards" className="mt-10 rounded-2xl border border-slate-600/40 bg-slate-950/55 p-5 shadow-lg">
          <h2 id="past-scorecards" className="text-sm font-semibold uppercase tracking-widest text-slate-400">Past VC scorecards</h2>
          {scorecards.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="num w-full text-left text-sm">
                <thead className="text-xs text-slate-400">
                  <tr>
                    <th className="py-1 font-normal">Date</th><th className="font-normal">Vertical</th><th className="font-normal">Grade</th>
                    <th className="font-normal">Exit</th><th className="font-normal">ARR</th><th className="font-normal">Valuation</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  {scorecards.map((c, i) => (
                    <tr key={`${c.finishedAt}-${i}`} className="border-t border-slate-800">
                      <td className="py-1">{new Date(c.finishedAt).toLocaleDateString()}</td>
                      <td>{VERTICALS[c.vertical]?.name ?? c.vertical}</td>
                      <td className="font-semibold">{c.grade} <span className="text-xs text-slate-400">({c.composite.toFixed(1)})</span></td>
                      <td>{c.title}</td>
                      <td>{money(c.arr)}</td>
                      <td>{money(c.valuation)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-400">No finished runs yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
