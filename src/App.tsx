import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import StartScreen from './components/StartScreen';
import { sfx } from './components/sfx';
import { reportError } from './errorReporting';
import { useGameStore } from './store/gameStore';

const Game = lazy(() => import('./Game'));

/** If the game chunk fails to load (offline, or a stale chunk after a redeploy), offer a reload instead of a blank page. */
class ChunkErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    reportError(error, 'react');
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid h-screen place-items-center text-center text-slate-300">
        <div>
          <p>The office failed to load. Your run is saved.</p>
          <button type="button" onClick={() => location.reload()} className="mt-3 rounded-full bg-cyan-400 px-4 py-1.5 text-sm font-semibold text-slate-900">
            Reload
          </button>
        </div>
      </div>
    );
  }
}

/** Maps game-state transitions to synth cues. Observes the store only; never changes it. */
function useGameSounds() {
  useEffect(
    () =>
      useGameStore.subscribe((s, prev) => {
        const g = s.game;
        const p = prev.game;
        if (!g || !p) return;
        const sameQuarter = g.quarter === p.quarter && g.timeline.length === p.timeline.length; // ignore rewinds/new games
        if (sameQuarter && g.nodes.length > p.nodes.length) sfx.pop();
        if (sameQuarter && g.edges.length > p.edges.length) sfx.snap();
        if (p.phase === 'SIMULATING' && g.phase !== 'SIMULATING' && g.lastReport) {
          if (g.lastReport.incidents.length) sfx.buzz();
          if (g.lastReport.deltas.cash > 0) setTimeout(sfx.chime, g.lastReport.incidents.length ? 450 : 0);
        }
      }),
    [],
  );
}

function Toast() {
  const toast = useGameStore((s) => s.toast);
  const dismiss = useGameStore((s) => s.dismissToast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismiss, 3500);
    return () => clearTimeout(t);
  }, [toast, dismiss]);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
      {toast && (
        <button
          type="button"
          onClick={dismiss}
          className="pointer-events-auto rounded-md border border-amber-500/40 bg-slate-900 px-4 py-2 text-sm text-amber-200 shadow-lg"
        >
          {toast}
        </button>
      )}
    </div>
  );
}

export default function App() {
  const hasGame = useGameStore((s) => s.game !== null);
  useGameSounds();

  if (!hasGame) {
    return (
      <>
        <StartScreen />
        <Toast />
      </>
    );
  }

  return (
    <>
      {/* The game screen (React Flow and the canvas) is its own chunk, so the start screen loads light. */}
      <ChunkErrorBoundary>
        <Suspense fallback={<div className="grid h-screen place-items-center text-sm text-slate-400">Opening the office…</div>}>
          <Game />
        </Suspense>
      </ChunkErrorBoundary>
      <Toast />
    </>
  );
}
