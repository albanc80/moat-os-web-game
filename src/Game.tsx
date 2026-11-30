import { ReactFlowProvider } from '@xyflow/react';
import CanvasWorkspace from './components/CanvasWorkspace';
import EndGameModal from './components/EndGameModal';
import LeftDock from './components/LeftDock';
import QuarterSummaryModal from './components/QuarterSummaryModal';
import RightDrawer from './components/RightDrawer';
import TopHUD from './components/TopHUD';
import { useGameStore } from './store/gameStore';

/** The in-game screen: HUD, dock, office canvas, drawer and blocking modals. Lazy-loaded by App. */
export default function Game() {
  const phase = useGameStore((s) => s.game?.phase);

  return (
    <ReactFlowProvider>
      {/* `inert` keeps keyboard focus inside a blocking modal (React 18 passes the raw attribute through). */}
      <div
        className="flex h-screen min-h-[640px] min-w-[1024px] flex-col gap-2 overflow-hidden bg-[#0F172A] p-2"
        {...((phase === 'SUMMARY' || phase === 'GAME_OVER') && { inert: '' })}
      >
        <TopHUD />
        <div className="flex min-h-0 flex-1 gap-2">
          <LeftDock />
          <main className="panel relative min-w-0 flex-1 overflow-hidden" aria-label="Office floor">
            <CanvasWorkspace />
          </main>
          <RightDrawer />
        </div>
      </div>
      {phase === 'SUMMARY' && <QuarterSummaryModal />}
      {phase === 'GAME_OVER' && <EndGameModal />}
    </ReactFlowProvider>
  );
}
