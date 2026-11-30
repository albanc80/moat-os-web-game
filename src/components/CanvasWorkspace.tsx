import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  Position,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type IsValidConnection,
  type NodeChangeset,
  type NodeHandle,
} from '@xyflow/react';
import { Redo2, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { INCIDENT_RISK_THRESHOLD } from '../engine/config';
import { canRemove } from '../engine/game';
import { analyzeGraph, canConnect } from '../engine/graph';
import { hintsFor } from '../engine/guidance';
import { useGameStore } from '../store/gameStore';
import type { NodeDefinition as NodeDef } from '../types/game';
import { HEALTH_STYLE, HINT_STYLE } from './format';
import IsometricEdge, { type CableEdge } from './IsometricEdge';
import IsometricNode, { hasOutputPort, type StationNode } from './IsometricNode';
import { DRAG_MIME } from './LeftDock';
import OfficeFloor from './OfficeFloor';
import {
  ART_H,
  BADGE_H,
  cableMode,
  floorBounds,
  nearestSlot,
  officeTier,
  placeBadges,
  routeCables,
  settleOnSlots,
  stationFloorPos,
  stationPorts,
  stationScreenPos,
  STATION_W,
  TILE,
  unproject,
  type Point,
  type Rotation,
} from './visuals';

const nodeTypes = { station: IsometricNode };

/** HTML handle box size (React Flow's default). */
const HANDLE = 6;
/**
 * Port boxes handed to React Flow with each node, so cable ends follow the camera turn at once instead
 * of waiting for React Flow to re-measure the handles in the DOM (which lagged a turn behind).
 * Must match the <Handle>s IsometricNode renders.
 */
function portHandles(def: NodeDef, ports: { in: Point; out: Point }): NodeHandle[] {
  const box = (p: Point) => ({ x: p.x - HANDLE / 2, y: p.y - HANDLE / 2, width: HANDLE, height: HANDLE });
  return [
    ...(def.maxInputs > 0 ? [{ type: 'target' as const, position: Position.Left, ...box(ports.in) }] : []),
    ...(hasOutputPort(def) ? [{ type: 'source' as const, position: Position.Right, ...box(ports.out) }] : []),
  ];
}
const edgeTypes = { cable: IsometricEdge };
const MAX_WORKERS = 6;

export default function CanvasWorkspace() {
  const game = useGameStore((s) => s.game)!;
  const { addNode, addEdge, removeEdge, removeNode, moveNode, undo, redo } = useGameStore.getState();
  const canUndo = useGameStore((s) => s.past.length > 0);
  const canRedo = useGameStore((s) => s.future.length > 0);
  // Camera: the default view, or one quarter turn to either side. All layout stays in the floor plan.
  const [turn, setTurn] = useState<-1 | 0 | 1>(0);
  const rot: Rotation = turn === -1 ? 3 : turn;
  const { screenToFlowPosition, fitBounds, setViewport, getZoom } = useReactFlow();
  const editable = game.phase === 'ARCHITECT';
  const simulating = game.phase === 'SIMULATING';
  const analysis = useMemo(() => analyzeGraph(game), [game]);
  const tier = officeTier(game.arr);

  // The floor is part of the layout: it fills the panel, the view cannot pan off it or zoom out past it,
  // and it refits whenever the panel is resized.
  const paneRef = useRef<HTMLDivElement>(null);
  const [{ w: paneW, h: paneH }, setPane] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    setPane({ w: el.clientWidth, h: el.clientHeight }); // first size now; the observer reports later changes
    const ro = new ResizeObserver(([e]) => setPane({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Badge sides, cable routes and the room size depend only on where stations are and what is wired,
  // so they are recomputed when the layout changes, not on every HITL tweak or quarter tick.
  const layoutKey = JSON.stringify([game.nodes.map((n) => [n.instanceId, n.position.x, n.position.y]), game.edges.map((e) => e.id)]);
  const layout = useMemo(() => {
    const plan = settleOnSlots(game.nodes); // floor-plan positions, each on a room slot
    const floor = floorBounds(plan, rot);
    const screen = new Map(plan.map((n) => [n.instanceId, stationScreenPos(n.position, floor.view)]));
    // Back to front, so nearer stations overlap the ones behind them in every camera turn.
    const depth = [...screen.entries()].sort((a, b) => a[1].y - b[1].y).map(([id]) => id);
    return {
      plan: new Map(plan.map((n) => [n.instanceId, n.position])),
      screen,
      floor,
      depth,
      ports: stationPorts(floor.view),
      badges: placeBadges(plan.map((n) => ({ instanceId: n.instanceId, position: screen.get(n.instanceId)! }))),
      routes: routeCables(plan, game.edges, floor.view),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- layoutKey captures the inputs that matter
  }, [layoutKey, rot]);
  const camera = layout.floor.view;
  const room = layout.floor.screen;
  // Pan range: the room's screen box, widened to the panel's shape so the room can be centred.
  const view = useMemo(() => {
    if (!paneW || !paneH) return { x: room.x, y: room.y, width: room.w, height: room.h };
    const aspect = paneW / paneH;
    const width = Math.max(room.w, room.h * aspect);
    const height = Math.max(room.h, room.w / aspect);
    return { x: room.x - (width - room.w) / 2, y: room.y - (height - room.h) / 2, width, height };
  }, [room, paneW, paneH]);
  const fitZoom = paneW && paneH ? Math.min(paneW / view.width, paneH / view.height) : 0.25;
  const lastPane = useRef({ w: 0, h: 0 });
  useEffect(() => {
    if (!paneW || !paneH) return;
    const resized = lastPane.current.w !== paneW || lastPane.current.h !== paneH;
    lastPane.current = { w: paneW, h: paneH };
    // On resize, frame the stations (readable), never zoomed out past the whole room. Computed from the
    // known station boxes rather than fitView, which needs React Flow to have measured the nodes first.
    if (resized) {
      const boxes = [...layout.screen.values()];
      const x0 = Math.min(...boxes.map((p) => p.x)), y0 = Math.min(...boxes.map((p) => p.y));
      const x1 = Math.max(...boxes.map((p) => p.x + STATION_W)), y1 = Math.max(...boxes.map((p) => p.y + BADGE_H * 2 + ART_H));
      const [cx, cy, bw, bh] = boxes.length ? [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 1.35, (y1 - y0) * 1.35] : [room.x + room.w / 2, room.y + room.h / 2, room.w, room.h];
      const zoom = Math.min(0.95, Math.max(fitZoom, Math.min(paneW / bw, paneH / bh)));
      void setViewport({ x: paneW / 2 - cx * zoom, y: paneH / 2 - cy * zoom, zoom });
    }
    // If the floor shrank below the current zoom, the void would show: snap back to the whole floor.
    else if (getZoom() < fitZoom - 1e-3) void fitBounds(view, { padding: 0 });
  }, [paneW, paneH, view, fitZoom, fitBounds, setViewport, getZoom, layout, room]);
  // A camera turn moves everything on screen: show the whole room from the new side.
  const lastRot = useRef(rot);
  useEffect(() => {
    if (lastRot.current === rot) return;
    lastRot.current = rot;
    void fitBounds(view, { padding: 0, duration: 250 });
  }, [rot, view, fitBounds]);

  // Ctrl/Cmd+Z undoes the last board edit; Ctrl+Y or Ctrl+Shift+Z redoes it. Text fields keep their own undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      const { past, future } = useGameStore.getState();
      if (k === 'z' && !e.shiftKey && past.length) undo();
      else if ((k === 'y' || (k === 'z' && e.shiftKey)) && future.length) redo();
      else return; // nothing to undo or redo: leave the keystroke alone
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);
  const topHint = useMemo(() => (game.phase === 'ARCHITECT' ? hintsFor(game, 1)[0] : undefined), [game]);

  // React Flow owns transient UI state (drag position, selection); the store owns game state.
  const [nodes, setNodes] = useState<StationNode[]>([]);
  const [edges, setEdges] = useState<CableEdge[]>([]);

  useEffect(() => {
    // Stations light up left to right during the simulation pulse.
    // Pulse runs along the flow (floor-plan x) of where stations are drawn.
    const flowX = (id: string) => layout.plan.get(id)?.x ?? 0;
    const order = game.nodes.map((n) => n.instanceId).sort((a, b) => flowX(a) - flowX(b));
    setNodes((prev) => {
      const selected = new Set(prev.filter((n) => n.selected).map((n) => n.id));
      // Carry React Flow's measured size over: without it every rebuild un-measures the stations and
      // their cables are hidden until React Flow measures them again.
      const measured = new Map(prev.map((n) => [n.id, n.measured]));
      return game.nodes.map((n) => ({
        id: n.instanceId,
        measured: measured.get(n.instanceId),
        handles: portHandles(analysis[n.instanceId].def, layout.ports),
        // With handles supplied, React Flow does not measure the node itself: give it the station box.
        initialWidth: STATION_W,
        initialHeight: BADGE_H + ART_H + 8,
        type: 'station',
        position: layout.screen.get(n.instanceId) ?? stationScreenPos(n.position, layout.floor.view),
        zIndex: layout.depth.indexOf(n.instanceId),
        selected: selected.has(n.instanceId),
        data: {
          node: n,
          analysis: analysis[n.instanceId],
          inCount: game.edges.filter((e) => e.targetInstanceId === n.instanceId).length,
          outCount: game.edges.filter((e) => e.sourceInstanceId === n.instanceId).length,
          editable,
          removable: canRemove(game, n.instanceId),
          simulating,
          simOrder: order.indexOf(n.instanceId),
          simTotal: order.length,
          badgeSide: layout.badges[n.instanceId] ?? 'top',
          ports: layout.ports,
        },
      }));
    });

    let workers = 0;
    setEdges((prev) => {
      const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return game.edges.map((e) => {
        const src = analysis[e.sourceInstanceId];
        const dst = analysis[e.targetInstanceId];
        const mode = cableMode(src?.health ?? 'OPTIMAL', (src?.risk ?? 0) > INCIDENT_RISK_THRESHOLD, dst?.health ?? 'OPTIMAL');
        // Mini-workers carry data cubes along healthy cables (or every cable while simulating), max 6.
        const worker = (simulating || mode === 'optimal') && workers < MAX_WORKERS ? workers++ : null;
        return {
          id: e.id,
          source: e.sourceInstanceId,
          target: e.targetInstanceId,
          type: 'cable',
          selected: selected.has(e.id),
          data: { mode, simulating, editable, worker, route: layout.routes[e.id] ?? null },
        };
      });
    });
  }, [game, analysis, editable, simulating, layout]);

  // Removals go through the engine (which validates SP cost, starter lock, phase); the store sync re-renders.
  const onNodesChange = useCallback(
    (changes: NodeChangeset<StationNode>) => {
      for (const c of changes.getByType('remove')) {
        removeNode(c.id);
        changes.remove(c);
      }
      setNodes((ns) => changes.applyTo(ns));
    },
    [removeNode],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<CableEdge>) => {
      for (const c of changes.getByType('remove')) {
        removeEdge(c.id);
        changes.remove(c);
      }
      setEdges((es) => changes.applyTo(es));
    },
    [removeEdge],
  );

  const isValidConnection: IsValidConnection = useCallback(
    (c) => editable && !!c.source && !!c.target && canConnect(game.nodes, game.edges, c.source, c.target).ok,
    [game.nodes, game.edges, editable],
  );

  const onConnect = useCallback((c: Connection) => addEdge(c.source, c.target), [addEdge]);

  // Veto the whole deletion (node + its edges) if any node may not be dismantled, so a rejected
  // node delete cannot silently strip its connections (e.g. starters in Q1, or out of Sprint Points).
  const onBeforeDelete = useCallback(
    async ({ nodes: doomed }: { nodes: StationNode[]; edges: CableEdge[] }) => {
      const blocked = doomed.map((n) => canRemove(game, n.id)).find((c) => !c.ok);
      const reason = blocked && !blocked.ok ? blocked.reason : doomed.length > game.sprintPoints ? 'Each dismantle costs 1 Sprint Point.' : null;
      if (reason) useGameStore.setState({ toast: reason });
      return !reason;
    },
    [game],
  );

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const defId = e.dataTransfer.getData(DRAG_MIME);
      if (!defId) return;
      // The drop point is where the plate centre should go: map it onto the floor and take the nearest free slot.
      const c = unproject(screenToFlowPosition({ x: e.clientX, y: e.clientY }), camera);
      addNode(defId, nearestSlot({ x: c.x - TILE / 2, y: c.y - TILE / 2 }, settleOnSlots(game.nodes)));
    },
    [addNode, screenToFlowPosition, game.nodes, camera],
  );

  return (
    <div ref={paneRef} className="h-full w-full">
    <ReactFlow<StationNode, CableEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeDragStop={(_, n, dragged) => {
        // Snap every dragged station (one, or a multi-selection) to the nearest free room slot under it.
        let board = settleOnSlots(game.nodes);
        let springBack = false;
        for (const d of dragged.length ? dragged : [n]) {
          const was = layout.screen.get(d.id);
          if (was && Math.abs(was.x - d.position.x) < 1 && Math.abs(was.y - d.position.y) < 1) continue; // a click, not a move
          const slot = nearestSlot(stationFloorPos(d.position, camera), board, d.id);
          const home = layout.plan.get(d.id);
          if (home && slot.x === home.x && slot.y === home.y) {
            springBack = true; // same slot: the view snaps back below
            continue;
          }
          moveNode(d.id, slot);
          board = board.map((b) => (b.instanceId === d.id ? { ...b, position: slot } : b)); // later drops see this one
        }
        if (springBack) setNodes((ns) => ns.map((x) => ({ ...x, position: layout.screen.get(x.id) ?? x.position })));
      }}
      onConnect={onConnect}
      isValidConnection={isValidConnection}
      onDrop={onDrop}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onBeforeDelete={onBeforeDelete}
      nodesConnectable={editable}
      nodesDraggable={editable}
      deleteKeyCode={editable ? 'Delete' : null}
      translateExtent={[[view.x, view.y], [view.x + view.width, view.y + view.height]]}
      minZoom={fitZoom}
      maxZoom={1.6}
      className="navy-backdrop"
    >
      {/* Faint blueprint dots that pan and zoom with the room; transparent so the navy backdrop shows through. */}
      <Background variant={BackgroundVariant.Dots} gap={32} size={1.6} color="#7DA2D640" bgColor="transparent" />
      <OfficeFloor tier={tier} bounds={layout.floor} />
      <Controls position="bottom-left">
        <ControlButton onClick={() => setTurn((t) => (t > -1 ? ((t - 1) as -1 | 0) : t))} disabled={turn === -1} title="Rotate view left" aria-label="Rotate view left">
          <RotateCcw size={14} aria-hidden />
        </ControlButton>
        <ControlButton onClick={() => setTurn((t) => (t < 1 ? ((t + 1) as 0 | 1) : t))} disabled={turn === 1} title="Rotate view right" aria-label="Rotate view right">
          <RotateCw size={14} aria-hidden />
        </ControlButton>
      </Controls>
      <MiniMap
        pannable
        zoomable
        position="top-right"
        style={{ width: 140, height: 90 }}
        className="!rounded-lg !border !border-slate-700 !bg-slate-900"
        maskColor="rgba(15,23,42,0.7)"
        nodeColor={(n) => HEALTH_STYLE[(n.data as StationNode['data']).analysis.health].stroke}
      />
      <div className="absolute left-3 top-3 z-10 flex items-center gap-2">
        <div className="pointer-events-none rounded-full border border-slate-700 bg-slate-950/85 px-3 py-1 text-[11px] uppercase tracking-widest text-slate-300">
          {tier === 'GARAGE' ? 'Scrappy Garage' : tier === 'LOFT' ? 'Series A Loft' : 'Enterprise Glass HQ'}
        </div>
        {editable && (
          <div className="flex overflow-hidden rounded-full border border-slate-700 bg-slate-950/85 text-[11px] text-slate-200">
            <button type="button" onClick={undo} disabled={!canUndo} title="Undo last change (Ctrl+Z)" className="flex items-center gap-1 px-2.5 py-1 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
              <Undo2 size={12} aria-hidden /> Undo
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)" className="flex items-center gap-1 border-l border-slate-700 px-2.5 py-1 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
              <Redo2 size={12} aria-hidden /> Redo
            </button>
          </div>
        )}
      </div>
      {topHint && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-24" role="status">
          <div className={`max-w-xl rounded-full border bg-slate-950/95 px-4 py-1.5 text-xs shadow-lg ${HINT_STYLE[topHint.tone].cls}`}>
            <span className="font-semibold">{HINT_STYLE[topHint.tone].symbol} {HINT_STYLE[topHint.tone].label}:</span>{' '}
            <span className="text-slate-200">{topHint.text}</span>
          </div>
        </div>
      )}
      {game.phase === 'EVENT' && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center">
          <div className="rounded-full border border-amber-500/40 bg-slate-900/95 px-4 py-2 text-sm text-amber-200 shadow-lg">
            Executive Inbox: resolve {game.activeEvents.length} decision{game.activeEvents.length > 1 ? 's' : ''} in the right panel to unlock the floor.
          </div>
        </div>
      )}
    </ReactFlow>
    </div>
  );
}
