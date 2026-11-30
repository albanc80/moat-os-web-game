import { Handle, NodeToolbar, Position, useViewport, type Node, type NodeProps } from '@xyflow/react';
import { Trash2 } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { DELETE_REFUND_RATE, HITL_COST_PER_NODE, TOKEN_COST_SCALE } from '../engine/config';
import type { NodeAnalysis } from '../engine/graph';
import { useGameStore } from '../store/gameStore';
import type { CanvasNode, NodeDefinition as NodeDef } from '../types/game';
import { HEALTH_STYLE, LAYER_STYLE, money } from './format';
import { CratesOverlay, FireOverlay, SpriteDefs, StationArt, STATION_VIEWBOX } from './StationSprites';
import { ART_H, BADGE_H, STATION_W as ART_W, stationFx, type BadgeSide, type Point } from './visuals';

export type StationData = {
  node: CanvasNode;
  analysis: NodeAnalysis;
  inCount: number;
  outCount: number;
  editable: boolean;
  removable: { ok: boolean; reason?: string };
  simulating: boolean;
  simOrder: number; // left-to-right rank, drives the sequential light-up
  simTotal: number;
  badgeSide: BadgeSide; // above the art, or below when a neighbour occupies that spot
  ports: { in: Point; out: Point }; // port centres in the node box for the current camera turn
};
export type StationNode = Node<StationData, 'station'>;

/** Product stations end the flow, so they have no output port. Shared with the handle boxes in CanvasWorkspace. */
export const hasOutputPort = (def: NodeDef) => def.layer !== 'BUSINESS_PRODUCT' && def.maxOutputs > 0;

const INSPECTOR_W = 256 + 12; // w-64 plus the toolbar offset
/** Ports are placed by their centre at plate-edge points, overriding React Flow's side anchoring. */
const portStyle = { right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' } as const;
const GAP = 8;

/**
 * Opens the inspector on whichever side of the station has room inside the canvas: below, above,
 * right, then left; if none fits, the side with the most space (the inspector then scrolls).
 * Mounted only for the selected station, so panning does not re-render the others.
 */
function PlacedInspector({ data, anchor }: { data: StationData; anchor: RefObject<HTMLDivElement | null> }) {
  const { x, y, zoom } = useViewport();
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ pos: Position; maxH?: number; align?: 'start' | 'center' | 'end' }>({ pos: Position.Bottom });
  useLayoutEffect(() => {
    const el = anchor.current;
    const pane = el?.closest('.react-flow')?.getBoundingClientRect();
    if (!el || !pane) return;
    const r = el.getBoundingClientRect();
    const h = panel.current?.scrollHeight ?? 340;
    const room = { below: pane.bottom - r.bottom - GAP, above: r.top - pane.top - GAP, right: pane.right - r.right - GAP, left: r.left - pane.left - GAP };
    const next =
      room.below >= h ? { pos: Position.Bottom }
      : room.above >= h ? { pos: Position.Top }
      : room.right >= INSPECTOR_W && pane.height - GAP * 2 >= h ? { pos: Position.Right }
      : room.left >= INSPECTOR_W && pane.height - GAP * 2 >= h ? { pos: Position.Left }
      : room.below >= room.above ? { pos: Position.Bottom, maxH: Math.max(160, room.below) }
      : { pos: Position.Top, maxH: Math.max(160, room.above) };
    // Above/below: centred, unless that would spill past a side of the canvas.
    const spill = (INSPECTOR_W - r.width) / 2;
    const vertical = next.pos === Position.Top || next.pos === Position.Bottom;
    const align = !vertical ? 'center' : r.left - spill < pane.left ? 'start' : r.right + spill > pane.right ? 'end' : 'center';
    setPlace((p) => (p.pos === next.pos && p.maxH === next.maxH && p.align === align ? p : { ...next, align }));
  }, [x, y, zoom, anchor]);
  return (
    <NodeToolbar isVisible position={place.pos} align={place.align} offset={6} style={{ zIndex: 20 }}>
      <div ref={panel} style={{ maxHeight: place.maxH }} className={place.maxH ? 'overflow-y-auto rounded-xl' : undefined}>
        <Inspector data={data} />
      </div>
    </NodeToolbar>
  );
}

function Inspector({ data }: { data: StationData }) {
  const { node, analysis, inCount, outCount, editable, removable } = data;
  const def = analysis.def;
  const health = HEALTH_STYLE[analysis.health];
  const setHitl = useGameStore((s) => s.setHitl);
  const removeNode = useGameStore((s) => s.removeNode);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(t);
  }, [confirming]);
  const hasOutputs = hasOutputPort(def);

  return (
    <div className="nodrag nopan nowheel pointer-events-auto w-64 rounded-xl border border-slate-600 bg-slate-900/95 p-3 text-xs shadow-2xl" role="dialog" aria-label={`${def.name} inspector`}>
      <div className={`text-[10px] uppercase tracking-widest ${LAYER_STYLE[def.layer].text}`}>{LAYER_STYLE[def.layer].label} station</div>
      <div className="text-sm font-semibold text-slate-50">{def.name}</div>
      <p className="mt-1 text-slate-400">{def.description}</p>
      <div className={`mt-2 inline-block rounded px-1.5 py-0.5 ${health.chip}`}>{health.symbol} {health.label}</div>
      <p className="mt-1 text-slate-400">{health.hint}</p>
      <dl className="num mt-2 grid grid-cols-2 gap-y-0.5 text-slate-300">
        <dt className="text-slate-500">OpEx</dt><dd>{money(def.quarterlyOpEx)}/q</dd>
        <dt className="text-slate-500">Tokens</dt><dd>{def.tokenCostPerUnit ? `$${(def.tokenCostPerUnit * TOKEN_COST_SCALE).toFixed(1)}/unit` : 'none'}</dd>
        {def.layer !== 'DATA' && (<><dt className="text-slate-500">Input quality</dt><dd>Q {Math.round(analysis.quality)}</dd></>)}
        {analysis.risk !== null && (<><dt className="text-slate-500">Incident risk</dt><dd className={analysis.risk > 0.55 ? 'text-rose-300' : ''}>{analysis.risk.toFixed(2)}{analysis.guarded ? ' · guarded' : ''}</dd></>)}
        <dt className="text-slate-500">Ports</dt><dd>in {inCount}/{def.maxInputs}{hasOutputs && ` · out ${outCount}/${def.maxOutputs}`}</dd>
      </dl>
      {def.hitlConfigurable && (
        <label className="mt-2 block">
          <span className="num flex justify-between text-slate-200">
            <span>Human-in-the-loop {node.hitlLevel}%</span>
            <span className="text-slate-400">{money((node.hitlLevel / 100) * HITL_COST_PER_NODE)}/q</span>
          </span>
          <input
            type="range" min={0} max={100} step={5} value={node.hitlLevel} disabled={!editable}
            onChange={(e) => setHitl(node.instanceId, Number(e.target.value))}
            className="hitl mt-1" aria-label={`${def.name} human-in-the-loop level`}
          />
        </label>
      )}
      {editable && (
        <button
          type="button"
          disabled={!removable.ok}
          title={removable.ok ? undefined : removable.reason}
          onClick={() => (confirming ? removeNode(node.instanceId) : setConfirming(true))}
          className={`mt-3 flex w-full items-center justify-center gap-1 rounded-md border px-2 py-1 disabled:cursor-not-allowed disabled:opacity-40 ${confirming ? 'border-rose-400 bg-rose-500/20 text-rose-100' : 'border-slate-600 text-slate-300 hover:border-rose-400 hover:text-rose-200'}`}
        >
          <Trash2 size={12} aria-hidden />
          {confirming ? 'Confirm dismantle' : `Dismantle (-1 SP, refund ${money(def.capitalCost * DELETE_REFUND_RATE)})`}
        </button>
      )}
      {!removable.ok && editable && <p className="mt-1 text-[11px] text-slate-500">{removable.reason}</p>}
    </div>
  );
}

function IsometricNode({ data, selected }: NodeProps<StationNode>) {
  const { node, analysis, simulating, simOrder, simTotal } = data;
  const def = analysis.def;
  const health = HEALTH_STYLE[analysis.health];
  const fx = stationFx(analysis.health, analysis.risk);
  const hasOutputs = hasOutputPort(def);
  const simDelay = `${Math.round((simOrder / Math.max(1, simTotal)) * 1100)}ms`;
  const tag = analysis.risk !== null ? `${money(def.quarterlyOpEx)}/q | Risk ${analysis.risk.toFixed(2)}` : `${money(def.quarterlyOpEx)}/q`;
  const root = useRef<HTMLDivElement>(null);
  // Badge sits above the art, or under the base when a neighbour occupies that spot (see placeBadges).
  const badgeTop = data.badgeSide === 'bottom' ? BADGE_H + ART_H + 2 : 0;

  return (
    <div ref={root} className="relative select-none" style={{ width: ART_W }} aria-label={`${def.name}, ${health.label}${fx.fire ? ', incident risk' : ''}`}>
      {/* ports sit on the plate's upstream and downstream edges, where cables meet the floor */}
      {def.maxInputs > 0 && <Handle type="target" position={Position.Left} style={{ ...portStyle, left: data.ports.in.x, top: data.ports.in.y }} className="!bg-slate-200" aria-label="Input" />}
      {hasOutputs && <Handle type="source" position={Position.Right} style={{ ...portStyle, left: data.ports.out.x, top: data.ports.out.y }} className="!bg-cyan-400" aria-label="Output" />}

      {/* floating label: status-coloured name pill, plus an incident pill when one is projected */}
      <div className="absolute inset-x-0 z-10 flex flex-col items-center justify-center gap-0.5" style={{ top: badgeTop, height: BADGE_H }} title={tag}>
        <span
          className={`pointer-events-auto flex max-w-[200px] cursor-pointer items-center gap-1.5 rounded-md border-2 px-2 py-0.5 text-[11px] font-semibold shadow-md ${selected ? 'ring-2 ring-cyan-300' : ''}`}
          style={{ borderColor: health.stroke, color: health.stroke, background: 'rgba(15,23,42,0.92)' }}
        >
          <span aria-hidden>{health.symbol}</span>
          <span className="truncate">{health.label} · <span className="text-slate-100">{def.name}</span></span>
        </span>
        {fx.fire && analysis.risk !== null && (
          <span className="num rounded-md border border-rose-500 bg-rose-950/95 px-1.5 text-[10px] font-bold text-rose-200 shadow">
            Risk {analysis.risk.toFixed(2)} ▲ INCIDENT
          </span>
        )}
      </div>

      {/* isometric station */}
      <div style={{ paddingTop: BADGE_H }}>
        {simulating && <div className="sim-light pointer-events-none absolute inset-x-0" style={{ top: BADGE_H, height: ART_H, animationDelay: simDelay }} aria-hidden />}
        <div className={`${fx.fire ? 'jitter' : ''} ${fx.hazard ? 'grayscale-[80%]' : ''}`}>
          <svg viewBox={STATION_VIEWBOX} width={ART_W} height={ART_H} role="img" aria-label={`${def.name} station`}>
            <SpriteDefs />
            <StationArt defId={def.id} layer={def.layer} />
            {fx.crates && <CratesOverlay />}
            {fx.fire && <FireOverlay />}
            {/* The station catches clicks only on its floor plate (and name badge), so cables running
                behind its tall art stay clickable. Plate: centre (0, 50), 100 x 100 on the floor. */}
            <polygon points="-86.6,50 0,0 86.6,50 0,100" fill="transparent" pointerEvents="all" className="cursor-pointer" />
          </svg>
        </div>
        {fx.hazard && (
          <div className="hazard-banner pointer-events-none absolute left-1/2 top-[52%] -translate-x-1/2 -rotate-[14deg] whitespace-nowrap px-1.5 py-1">
            <span className="block bg-yellow-300 px-1.5 text-[11px] font-black tracking-wider text-slate-950">COMMODITIZED // ZERO MOAT</span>
          </div>
        )}
      </div>

      {/* compact HITL bar under the base (full slider lives in the inspector) */}
      {def.hitlConfigurable && (
        <div className="mx-auto -mt-3 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800" title={`Human-in-the-loop ${node.hitlLevel}%`} aria-hidden>
          <div className="h-full bg-violet-400" style={{ width: `${node.hitlLevel}%` }} />
        </div>
      )}

      {/* floating cost / revenue pops during the simulation pulse */}
      {simulating && (
        <div className="pointer-events-none absolute inset-x-0 flex flex-col items-center" style={{ top: BADGE_H + 20 }}>
          <span className="float-up num text-xs font-bold text-rose-300" style={{ animationDelay: simDelay }}>-{money(def.quarterlyOpEx)}</span>
          {def.baseImpact.arrGrowthMultiplier > 1 && (
            <span className="float-up num text-xs font-bold text-emerald-300" style={{ animationDelay: simDelay }}>+ARR</span>
          )}
        </div>
      )}

      {selected && <PlacedInspector data={data} anchor={root} />}
    </div>
  );
}

export default memo(IsometricNode);
