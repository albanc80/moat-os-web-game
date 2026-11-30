import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import { X } from 'lucide-react';
import { memo } from 'react';
import { useGameStore } from '../store/gameStore';
import { roundedPath, type CableMode, type Point } from './visuals';

export type CableData = {
  mode: CableMode;
  simulating: boolean;
  editable: boolean;
  worker: number | null;
  /** Obstacle-avoiding corner points from routeCables, or null when no route was found. */
  route: Point[] | null;
};

/** React Flow reports a cable end at the port's outer edge, 6px from the port centre the route uses. */
const near = (a: Point, x: number, y: number) => Math.abs(a.x - x) < 8 && Math.abs(a.y - y) < 8;
export type CableEdge = Edge<CableData, 'cable'>;

const CORE: Record<CableMode, string> = { optimal: '#22D3EE', backlog: '#F59E0B', glitch: '#F43F5E' };

/** Tiny courier carrying a glowing data cube, walking along the cable. */
function Worker({ path, index, simulating }: { path: string; index: number; simulating: boolean }) {
  const dur = simulating ? '2.2s' : '7s';
  return (
    <g className="worker" aria-hidden>
      <animateMotion dur={dur} begin={`${index * 1.1}s`} repeatCount="indefinite" path={path} keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" />
      <ellipse cx={0} cy={2} rx={5} ry={2.2} fill="rgba(2,6,23,0.5)" />
      <rect x={-3} y={-9} width={6} height={9} rx={2} fill={['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#a78bfa', '#fb923c'][index % 6]} />
      <circle cx={0} cy={-12} r={3} fill="#fcd9b6" />
      <rect x={-3} y={-21} width={6} height={6} rx={1} fill="#22d3ee" />
    </g>
  );
}

/** Floor-routed fiber conduit: dark casing, glowing core, packets whose motion reflects health. */
function IsometricEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<CableEdge>) {
  const removeEdge = useGameStore((s) => s.removeEdge);
  // Use the route around the stations when it still matches the live ports; while a station is being
  // dragged (its stored position lags), fall back to a plain step path until the drop re-routes it.
  const route = data?.route;
  const routed = route && route.length >= 2 && near(route[0], sourceX, sourceY) && near(route[route.length - 1], targetX, targetY);
  const [stepPath, stepX, stepY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 6, offset: 28 });
  const mid = routed ? route[Math.floor(route.length / 2)] : null;
  const path = routed ? roundedPath(route) : stepPath;
  const labelX = mid ? (mid.x + route![Math.floor(route!.length / 2) - 1].x) / 2 : stepX;
  const labelY = mid ? (mid.y + route![Math.floor(route!.length / 2) - 1].y) / 2 : stepY;
  const mode = data?.mode ?? 'optimal';
  const core = CORE[mode];
  const sim = !!data?.simulating;

  return (
    <>
      {/* ponytail: glow is a wide translucent stroke, not a CSS drop-shadow; filters on animated SVG repaint every frame */}
      <path d={path} fill="none" stroke={core} strokeWidth={selected ? 14 : 11} strokeOpacity={0.16} strokeLinecap="round" />
      {/* interactionWidth: a wide invisible hit stroke, so short cables are easy to click anywhere along them */}
      <BaseEdge id={`${id}-casing`} path={path} interactionWidth={30} style={{ stroke: '#0F172A', strokeWidth: selected ? 9 : 6, strokeLinecap: 'round' }} />
      <path d={path} fill="none" stroke={core} strokeWidth={2.5} strokeOpacity={0.85} className={mode === 'glitch' ? 'glitch-core' : undefined} />

      {mode === 'optimal' &&
        [0, 1, 2].map((i) => (
          <g key={i} className="flow-packet">
            <circle r={7} fill="#22D3EE" fillOpacity={0.25} />
            <circle r={3.5} fill="#a5f3fc" />
            <animateMotion dur={sim ? '0.5s' : '2.4s'} begin={`${i * (sim ? 0.17 : 0.8)}s`} repeatCount="indefinite" path={path} />
          </g>
        ))}

      {mode === 'backlog' &&
        [0, 1, 2, 3].map((i) => (
          // fast at first, then crawling and bunching up near the starved target
          <rect key={i} x={-3} y={-3} width={6} height={6} rx={1} fill="#F59E0B" className="flow-packet">
            <animateMotion dur={sim ? '2s' : '6s'} begin={`${i * 0.9}s`} repeatCount="indefinite" path={path} keyPoints="0;0.78;0.93" keyTimes="0;0.35;1" calcMode="linear" />
          </rect>
        ))}

      {mode === 'glitch' &&
        [0, 1, 2].map((i) => (
          // jagged, back-and-forth sparks
          <path key={i} d="M-4,0 l3,-4 l2,5 l3,-4" stroke={i % 2 ? '#e879f9' : '#F43F5E'} strokeWidth={2} fill="none" className="flow-packet spark">
            <animateMotion dur={sim ? '0.5s' : '0.9s'} begin={`${i * 0.3}s`} repeatCount="indefinite" path={path} keyPoints="0;0.35;0.22;0.6;0.48;0.85;1" keyTimes="0;0.2;0.3;0.5;0.6;0.85;1" calcMode="linear" />
          </path>
        ))}

      {data?.worker !== null && data?.worker !== undefined && <Worker path={path} index={data.worker} simulating={sim} />}

      {selected && data?.editable && (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={() => removeEdge(id)}
            className="nodrag nopan absolute rounded-full border border-slate-600 bg-slate-900 p-1 text-slate-300 hover:text-rose-300"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: 'all' }}
            aria-label="Remove cable"
            title="Remove cable (free)"
          >
            <X size={12} aria-hidden />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export default memo(IsometricEdge);
