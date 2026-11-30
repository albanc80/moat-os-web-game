// Pure presentation rules for the isometric office. No engine math lives here: everything is derived
// from existing GameState / NodeAnalysis values.
//
// Two spaces:
//  - Floor plan (logical): top-down, x runs along the rooms (Data → AI → Product), y runs across them.
//    Saved station positions, room slots, collision and cable routing all live here.
//  - Screen (display): the floor plan seen isometrically, via `iso()`. React Flow node positions,
//    ports and cable paths are projections of floor-plan geometry.
import { getNodeDef } from '../data/nodeCatalog';
import { INCIDENT_RISK_THRESHOLD } from '../engine/config';
import type { CanvasNode, NodeHealth, NodeLayer } from '../types/game';

export type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };

// ---- isometric projection --------------------------------------------------------------------

const C = 0.866; // cos 30°
const S = 0.5; // sin 30°
/** Floor plan → screen. Same projection as the station sprites, so their plates sit flush on the floor. */
export const iso = (p: Point): Point => ({ x: (p.x - p.y) * C, y: (p.x + p.y) * S });
/** Screen → floor plan. */
export const fromIso = (p: Point): Point => ({ x: (p.x / C + p.y / S) / 2, y: (p.y / S - p.x / C) / 2 });
/** SVG transform that draws floor-plan shapes isometrically (iso() as a matrix). */
export const ISO_MATRIX = `matrix(${C} ${S} ${-C} ${S} 0 0)`;

// ---- camera rotation -------------------------------------------------------------------------

/** Quarter turns of the camera around the room (0 = the default view, Data room at the back left). */
export type Rotation = 0 | 1 | 2 | 3;
/** Camera rotation plus the room's floor-plan size, which the turn pivots on. */
export interface View {
  rot: Rotation;
  w: number;
  h: number;
}
export const DEFAULT_VIEW: View = { rot: 0, w: 0, h: 0 };

/** Floor plan -> the plan as the turned camera sees it, kept in the positive quadrant. */
function turn(p: Point, v: View): Point {
  switch (v.rot) {
    case 1: return { x: v.h - p.y, y: p.x };
    case 2: return { x: v.w - p.x, y: v.h - p.y };
    case 3: return { x: p.y, y: v.w - p.x };
    default: return p;
  }
}
function unturn(p: Point, v: View): Point {
  switch (v.rot) {
    case 1: return { x: p.y, y: v.h - p.x };
    case 2: return { x: v.w - p.x, y: v.h - p.y };
    case 3: return { x: v.w - p.y, y: p.x };
    default: return p;
  }
}
/**
 * Floor plan -> screen through a turned camera. Every layout rule (slots, routing, zones) stays in the
 * floor plan; only this projection changes with the view. The painted sprites keep their angle: their
 * square plates still sit flush on the floor after a quarter turn.
 */
export const project = (p: Point, v: View = DEFAULT_VIEW): Point => iso(turn(p, v));
/** Screen -> floor plan through a turned camera. */
export const unproject = (p: Point, v: View = DEFAULT_VIEW): Point => unturn(fromIso(p), v);
/** project() as an SVG matrix, for shapes authored in floor-plan units. */
export function projectMatrix(v: View = DEFAULT_VIEW): string {
  const o = project({ x: 0, y: 0 }, v), ex = project({ x: 1, y: 0 }, v), ey = project({ x: 0, y: 1 }, v);
  return `matrix(${ex.x - o.x} ${ex.y - o.y} ${ey.x - o.x} ${ey.y - o.y} ${o.x} ${o.y})`;
}
/** A floor-plan direction as a screen offset. */
export function projectDir(d: Point, v: View = DEFAULT_VIEW): Point {
  const a = project(d, v), o = project({ x: 0, y: 0 }, v);
  return { x: a.x - o.x, y: a.y - o.y };
}

// ---- station geometry ------------------------------------------------------------------------

/** Station node box on screen (px): the floating badge strip, then the sprite. */
export const STATION_W = 190;
export const BADGE_H = 46;
export const ART_H = 195;
/** The sprite's floor plate is 100 sprite units drawn at 0.95 px each: a 95-unit square on the floor plan. */
export const TILE = 95;
/** Plate centre inside the node box (sprite viewBox -100 -90 200 205; plate centre is sprite (0, 50)). */
const PLATE_CENTER: Point = { x: STATION_W / 2, y: BADGE_H + ART_H * (140 / 205) };
const ART_BOTTOM = BADGE_H + ART_H + 8; // art plus the HITL bar under it

/** Ports inside the node box: input at the middle of the plate's upstream (-x) edge, output at its downstream (+x) edge. */
export function stationPorts(v: View = DEFAULT_VIEW): { in: Point; out: Point } {
  const d = projectDir({ x: TILE / 2, y: 0 }, v);
  return { in: { x: PLATE_CENTER.x - d.x, y: PLATE_CENTER.y - d.y }, out: { x: PLATE_CENTER.x + d.x, y: PLATE_CENTER.y + d.y } };
}

/** Screen position (node top-left) of a station whose floor tile starts at `p`. */
export function stationScreenPos(p: Point, v: View = DEFAULT_VIEW): Point {
  const c = project({ x: p.x + TILE / 2, y: p.y + TILE / 2 }, v);
  return { x: c.x - PLATE_CENTER.x, y: c.y - PLATE_CENTER.y };
}
/** Floor tile (top-left) under a station whose node box sits at screen position `p`. */
export function stationFloorPos(p: Point, v: View = DEFAULT_VIEW): Point {
  const c = unproject({ x: p.x + PLATE_CENTER.x, y: p.y + PLATE_CENTER.y }, v);
  return { x: c.x - TILE / 2, y: c.y - TILE / 2 };
}

// ---- rooms and slots -------------------------------------------------------------------------

export interface Zone {
  layer: NodeLayer;
  label: string;
  room: string;
  x: number; // floor plan: where the room starts along the flow axis
  width: number;
  cols: number;
}

export const SLOT_PITCH = 160; // slot spacing: a tile plus an aisle wide enough for cables
const ROOM_PAD = 50; // from room walls to the first slot
const BASE_ROWS = 4;

/** Three rooms along the flow axis: Data → AI / Control → Product. */
export const ZONES: Zone[] = [
  { layer: 'DATA', label: 'DATA & INFRA', room: 'Server Room', x: 0, width: 360, cols: 2 },
  { layer: 'AI_CONTROL', label: 'AI & GUARDRAILS', room: 'Glass AI Lab', x: 360, width: 360, cols: 2 },
  { layer: 'BUSINESS_PRODUCT', label: 'PRODUCT & REVENUE', room: 'Open Office', x: 720, width: 520, cols: 3 },
];
export const ROOM_DEPTH = ROOM_PAD * 2 + (BASE_ROWS - 1) * SLOT_PITCH + TILE; // floor plan y extent with 4 rows

const slotAt = (z: Zone, col: number, row: number): Point => ({ x: z.x + ROOM_PAD + col * SLOT_PITCH, y: ROOM_PAD + row * SLOT_PITCH });
const sameSpot = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
/** Every slot of every room, with `extraRows` beyond the base rows (rooms grow toward the viewer). */
function allSlots(extraRows: number): Point[] {
  const out: Point[] = [];
  for (const z of ZONES) for (let row = 0; row < BASE_ROWS + extraRows; row++) for (let c = 0; c < z.cols; c++) out.push(slotAt(z, c, row));
  return out;
}

type Placed = Pick<CanvasNode, 'position'> & { instanceId?: string };

/** First free slot in the layer's room, front to back, left to right. */
export function zoneSlot(layer: NodeLayer, nodes: Pick<CanvasNode, 'position'>[]): Point {
  const z = ZONES.find((zz) => zz.layer === layer)!;
  for (let row = 0; ; row++) {
    for (let c = 0; c < z.cols; c++) {
      const p = slotAt(z, c, row);
      if (!nodes.some((n) => sameSpot(n.position, p))) return p;
    }
  }
}

/** Nearest free slot (any room) to a floor-plan point: where a dropped or dragged station lands. */
export function nearestSlot(want: Point, nodes: Placed[], ignoreId?: string): Point {
  const others = nodes.filter((n) => n.instanceId !== ignoreId);
  const maxRow = Math.max(0, ...others.map((n) => Math.round((n.position.y - ROOM_PAD) / SLOT_PITCH)));
  const free = allSlots(Math.max(0, maxRow - BASE_ROWS + 2)).filter((s) => !others.some((n) => sameSpot(n.position, s)));
  const c = { x: want.x + TILE / 2, y: want.y + TILE / 2 };
  return free.reduce((best, s) => (Math.hypot(s.x + TILE / 2 - c.x, s.y + TILE / 2 - c.y) < Math.hypot(best.x + TILE / 2 - c.x, best.y + TILE / 2 - c.y) ? s : best));
}

/**
 * Where each station is drawn: on its saved slot if that slot is valid and not taken; otherwise (older
 * saves, event-placed stations) in the next free slot of its own room. Deterministic for a given board.
 */
export function settleOnSlots<T extends Pick<CanvasNode, 'instanceId' | 'position' | 'nodeDefId'>>(nodes: T[]): T[] {
  const valid = allSlots(20);
  const taken: Point[] = [];
  const out = new Map<string, T>();
  for (const n of nodes) {
    if (valid.some((s) => sameSpot(s, n.position)) && !taken.some((t) => sameSpot(t, n.position))) {
      taken.push(n.position);
      out.set(n.instanceId, n);
    }
  }
  for (const n of nodes) {
    if (out.has(n.instanceId)) continue;
    const p = zoneSlot(getNodeDef(n.nodeDefId).layer, taken.map((position) => ({ position })));
    taken.push(p);
    out.set(n.instanceId, { ...n, position: p });
  }
  return nodes.map((n) => out.get(n.instanceId)!);
}

// ---- floor extent ----------------------------------------------------------------------------

export const WALL_H = 150; // back walls, screen px
export const SLAB_H = 22; // visible thickness of the floor slab's front edges

export interface FloorBounds {
  /** Floor plan rectangle of the whole office. */
  plan: Rect;
  /** Screen box enclosing floor, walls and slab. */
  screen: Rect;
  /** The camera the screen box was projected through. */
  view: View;
}

/** The office grows toward the viewer when a room fills up; its rooms keep their width. */
export function floorBounds(nodes: Pick<CanvasNode, 'position'>[], rot: Rotation = 0): FloorBounds {
  const last = ZONES[ZONES.length - 1];
  const w = Math.max(last.x + last.width, ...nodes.map((n) => n.position.x + TILE + ROOM_PAD));
  const h = Math.max(ROOM_DEPTH, ...nodes.map((n) => n.position.y + TILE + ROOM_PAD));
  const view: View = { rot, w, h };
  const PAD = 24; // wall caps and the slab shadow reach a little past the floor outline
  const corners = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }].map((p) => project(p, view));
  const left = Math.min(...corners.map((p) => p.x)) - PAD;
  const right = Math.max(...corners.map((p) => p.x)) + PAD;
  const top = Math.min(...corners.map((p) => p.y)) - WALL_H - PAD;
  const bottom = Math.max(...corners.map((p) => p.y)) + SLAB_H + PAD;
  return { plan: { x: 0, y: 0, w, h }, screen: { x: left, y: top, w: right - left, h: bottom - top }, view };
}

// ---- name badges (screen space) --------------------------------------------------------------

const overlapArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const artRect = (p: Point): Rect => ({ x: p.x + 30, y: p.y + BADGE_H + 20, w: STATION_W - 60, h: ART_BOTTOM - BADGE_H - 20 });

export type BadgeSide = 'top' | 'bottom';

/**
 * Puts each station's name badge above its art, or below when the top spot would sit on another
 * station or another badge. Greedy, back to front; ties keep the badge on top. Screen positions.
 */
export function placeBadges(nodes: Pick<CanvasNode, 'instanceId' | 'position'>[]): Record<string, BadgeSide> {
  const arts = nodes.map((n) => ({ id: n.instanceId, r: artRect(n.position) }));
  const placed: Rect[] = [];
  const out: Record<string, BadgeSide> = {};
  for (const n of [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)) {
    const spots: Record<BadgeSide, Rect> = {
      top: { x: n.position.x + 10, y: n.position.y + 6, w: STATION_W - 20, h: BADGE_H - 10 },
      bottom: { x: n.position.x + 10, y: n.position.y + ART_BOTTOM + 2, w: STATION_W - 20, h: BADGE_H - 10 },
    };
    const clash = (r: Rect) =>
      arts.reduce((sum, a) => (a.id !== n.instanceId ? sum + overlapArea(r, a.r) : sum), 0) +
      placed.reduce((sum, q) => sum + overlapArea(r, q), 0);
    const side: BadgeSide = clash(spots.top) > 0 && clash(spots.bottom) < clash(spots.top) ? 'bottom' : 'top';
    out[n.instanceId] = side;
    placed.push(spots[side]);
  }
  return out;
}

// ---- cable routing (floor plan) --------------------------------------------------------------

const GRID = 20;
const CLEARANCE = 14; // keep cables this far from station plates
const STUB = 24; // straight run out of a port before the first bend
const TURN_COST = 6; // in grid steps: prefer fewer bends over slightly shorter routes

/** Minimal binary min-heap of [priority, value]. */
function minHeap() {
  const a: [number, number][] = [];
  return {
    get size() { return a.length; },
    push(item: [number, number]) {
      a.push(item);
      for (let i = a.length - 1; i > 0; ) {
        const p = (i - 1) >> 1;
        if (a[p][0] <= a[i][0]) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    },
    pop(): [number, number] {
      const top = a[0];
      const last = a.pop()!;
      if (a.length) {
        a[0] = last;
        for (let i = 0; ; ) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < a.length && a[l][0] < a[m][0]) m = l;
          if (r < a.length && a[r][0] < a[m][0]) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    },
  };
}

/** Drops duplicate and collinear points, keeping the ends. */
function corners(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const a = out[out.length - 2], b = out[out.length - 1];
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

/**
 * Orthogonal (floor plan) cable route from a source port to a target port, flowing in +x, that never
 * crosses a station: A* over a 20-unit grid with stations as obstacles and a penalty per bend.
 * Returns corner points (ports included), or null when no route exists (the caller falls back).
 * ponytail: plain grid A* per edge, fine for the ~30 cables a board holds; memoised by the caller.
 */
export function routeCable(from: Point, to: Point, obstacles: Rect[]): Point[] | null {
  const blocks = obstacles.map((r) => ({ x: r.x - CLEARANCE, y: r.y - CLEARANCE, w: r.w + 2 * CLEARANCE, h: r.h + 2 * CLEARANCE }));
  const start = { x: from.x + STUB, y: from.y };
  const goal = { x: to.x - STUB, y: to.y };
  const xs = [start.x, goal.x, ...blocks.flatMap((b) => [b.x, b.x + b.w])];
  const ys = [start.y, goal.y, ...blocks.flatMap((b) => [b.y, b.y + b.h])];
  // Grid aligned to the source port, so the run out of it is exactly straight.
  const ox = start.x - Math.ceil((start.x - Math.min(...xs)) / GRID + 4) * GRID;
  const oy = start.y - Math.ceil((start.y - Math.min(...ys)) / GRID + 4) * GRID;
  const cols = Math.ceil((Math.max(...xs) + 4 * GRID - ox) / GRID) + 1;
  const rows = Math.ceil((Math.max(...ys) + 4 * GRID - oy) / GRID) + 1;
  const cellOf = (p: Point) => ({ c: Math.round((p.x - ox) / GRID), r: Math.round((p.y - oy) / GRID) });
  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = ox + c * GRID, y = oy + r * GRID;
      if (blocks.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)) blocked[r * cols + c] = 1;
    }
  }
  const s = cellOf(start);
  const g = cellOf(goal);
  blocked[s.r * cols + s.c] = 0;
  blocked[g.r * cols + g.c] = 0;

  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 0 = +x, the flow direction
  const key = (c: number, r: number, d: number) => (r * cols + c) * 4 + d;
  const cost = new Float64Array(cols * rows * 4).fill(Infinity);
  const prev = new Int32Array(cols * rows * 4).fill(-1);
  const open = minHeap();
  const h = (c: number, r: number) => Math.abs(c - g.c) + Math.abs(r - g.r);
  const k0 = key(s.c, s.r, 0); // leave the source heading +x
  cost[k0] = 0;
  open.push([h(s.c, s.r), k0]);
  let found = -1;
  while (open.size) {
    const [, k] = open.pop();
    const d = k % 4;
    const idx = (k - d) / 4;
    const c = idx % cols, r = (idx - c) / cols;
    if (c === g.c && r === g.r && d === 0) { found = k; break; } // arrive heading +x, into the input port
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue; // no U-turn in place
      const nc = c + DIRS[nd][0], nr = r + DIRS[nd][1];
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || blocked[nr * cols + nc]) continue;
      const nk = key(nc, nr, nd);
      const ncost = cost[k] + 1 + (nd === d ? 0 : TURN_COST);
      if (ncost < cost[nk]) {
        cost[nk] = ncost;
        prev[nk] = k;
        open.push([ncost + h(nc, nr), nk]);
      }
    }
  }
  if (found < 0) return null;

  const cells: Point[] = [];
  for (let k = found; k >= 0; k = prev[k]) {
    const idx = Math.floor(k / 4);
    cells.push({ x: ox + (idx % cols) * GRID, y: oy + Math.floor(idx / cols) * GRID });
  }
  cells.reverse();
  // Ports can sit between grid lines: join them with short straight runs, then keep only the corners.
  let pts = corners([from, { x: cells[0].x, y: from.y }, ...cells, { x: cells[cells.length - 1].x, y: to.y }, to]);

  // The target port rarely sits on the grid, leaving a small step before it. Slide the run ahead of
  // any such step onto the step's far side when that run (and the segment feeding it) stays clear.
  const clear = (a: Point, b: Point) =>
    !blocks.some((k) => Math.min(a.x, b.x) < k.x + k.w && Math.max(a.x, b.x) > k.x && Math.min(a.y, b.y) < k.y + k.h && Math.max(a.y, b.y) > k.y);
  for (let i = 2; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 2], pts[i - 1], pts[i], pts[i + 1]];
    const tinyStep = p1.x === p2.x && Math.abs(p1.y - p2.y) < GRID && p2.y === p3.y;
    if (!tinyStep || i - 2 === 0) continue; // p0 is the source port: it cannot move
    const q0 = { x: p0.x, y: p2.y }, q1 = { x: p1.x, y: p2.y };
    if (clear(q0, q1) && clear(pts[i - 3], q0)) {
      pts = corners([...pts.slice(0, i - 2), q0, q1, ...pts.slice(i)]);
      i = 1; // re-scan the simplified path
    }
  }
  return pts;
}

/** Floor-plan ports and station obstacles for a board, one route per edge, returned in screen space. */
export function routeCables(
  nodes: Pick<CanvasNode, 'instanceId' | 'position'>[],
  edges: { id: string; sourceInstanceId: string; targetInstanceId: string }[],
  view: View = DEFAULT_VIEW,
): Record<string, Point[] | null> {
  const byId = new Map(nodes.map((n) => [n.instanceId, n.position]));
  const obstacles = nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: TILE, h: TILE }));
  const out: Record<string, Point[] | null> = {};
  for (const e of edges) {
    const s = byId.get(e.sourceInstanceId);
    const t = byId.get(e.targetInstanceId);
    const plan = s && t ? routeCable({ x: s.x + TILE, y: s.y + TILE / 2 }, { x: t.x, y: t.y + TILE / 2 }, obstacles) : null;
    out[e.id] = plan ? plan.map((p) => project(p, view)) : null;
  }
  return out;
}

/** SVG path through corner points (any angle), with rounded bends. */
export function roundedPath(pts: Point[], radius = 10): string {
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], p = pts[i], b = pts[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    if (!la || !lb) continue;
    const r = Math.min(radius, la / 2, lb / 2);
    const u = { x: (p.x - a.x) / la, y: (p.y - a.y) / la };
    const v = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb };
    d += ` L${p.x - u.x * r},${p.y - u.y * r} Q${p.x},${p.y} ${p.x + v.x * r},${p.y + v.y * r}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${z.x},${z.y}`;
}

// ---- office tier, effects, cable modes -------------------------------------------------------

export type OfficeTier = 'GARAGE' | 'LOFT' | 'HQ';

export function officeTier(arr: number): OfficeTier {
  if (arr < 500_000) return 'GARAGE';
  if (arr <= 2_000_000) return 'LOFT';
  return 'HQ';
}

export interface StationFx {
  fire: boolean; // smoke, sparks, engineer with extinguisher, beacon, jitter
  crates: boolean; // backed-up data crates + caution sign
  hazard: boolean; // desaturated + COMMODITIZED banner
}

/**
 * Fire shows whenever an incident is likely: the HALLUCINATING status, or projected risk above the
 * incident threshold (the spec's "HALLUCINATING (Risk > 0.55)" covers both engine signals).
 */
export function stationFx(health: NodeHealth, risk: number | null): StationFx {
  return {
    fire: health === 'HALLUCINATING' || (risk !== null && risk > INCIDENT_RISK_THRESHOLD),
    crates: health === 'BOTTLENECKED',
    hazard: health === 'COMMODITIZED',
  };
}

export type CableMode = 'optimal' | 'backlog' | 'glitch';

/** Glitch if the sender is producing bad output; backlog if the receiver is starved; otherwise a clean flow. */
export function cableMode(sourceHealth: NodeHealth, sourceRisky: boolean, targetHealth: NodeHealth): CableMode {
  if (sourceHealth === 'HALLUCINATING' || sourceRisky) return 'glitch';
  if (targetHealth === 'BOTTLENECKED' || sourceHealth === 'BOTTLENECKED') return 'backlog';
  return 'optimal';
}
