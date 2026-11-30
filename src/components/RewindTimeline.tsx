import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { money } from './format';

/** Rewind & Pivot: every quarter start is a restorable snapshot (taken before that quarter's events). */
export default function RewindTimeline() {
  const game = useGameStore((s) => s.game)!;
  const rewind = useGameStore((s) => s.rewindToQuarter);
  const [pending, setPending] = useState<number | null>(null);
  const entries = game.timeline.filter((t) => game.phase === 'GAME_OVER' || t.quarter < game.quarter);

  if (!entries.length) return <p className="text-xs text-slate-400">Past quarters appear here once you have played one.</p>;

  return (
    <ol className="space-y-1.5" aria-label="Rewind timeline">
      {entries.map((t) => {
        const snap = game.history.find((h) => h.quarter === t.quarter);
        const incidents = snap?.incidents.length ?? 0;
        return (
          <li key={t.quarter} className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-900/60 px-2 py-1.5 text-xs">
            <span className="num w-8 font-semibold text-cyan-300">Q{t.quarter}</span>
            <span className="num flex-1 text-slate-300">
              {money(t.cash)} cash · {money(t.arr)} ARR · {t.nodes.length} nodes
              {incidents > 0 && <span className="text-rose-300"> · ▲{incidents}</span>}
            </span>
            {pending === t.quarter ? (
              <>
                <button type="button" className="rounded bg-amber-500 px-2 py-0.5 font-semibold text-slate-950" onClick={() => { setPending(null); rewind(t.quarter); }}>
                  Confirm
                </button>
                <button type="button" className="rounded border border-slate-700 px-2 py-0.5 text-slate-300" onClick={() => setPending(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-slate-300 hover:border-amber-400 hover:text-amber-200"
                onClick={() => setPending(t.quarter)}
                aria-label={`Rewind to the start of Q${t.quarter}`}
              >
                <RotateCcw size={12} aria-hidden /> Rewind
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
