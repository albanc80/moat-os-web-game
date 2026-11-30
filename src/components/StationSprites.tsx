// Hand-built isometric SVG art for stations. Pure presentation; no game logic.
import { useState } from 'react';
import type { NodeLayer } from '../types/game';

type V3 = [x: number, y: number, z: number];

/** Isometric projection: +x runs right-down, +y runs left-down, +z is up. */
const P = ([x, y, z]: V3): [number, number] => [(x - y) * 0.866, (x + y) * 0.5 - z];
const pts = (...vs: V3[]) => vs.map((v) => P(v).map((n) => n.toFixed(1)).join(',')).join(' ');

interface BoxProps {
  x: number; y: number; w: number; d: number; h: number; z?: number;
  top: string; left: string; right: string; stroke?: string; opacity?: number; className?: string;
}

/** Cuboid with its three visible faces (top, +y face on the left, +x face on the right). */
export function IsoBox({ x, y, w, d, h, z = 0, top, left, right, stroke = '#0b1220', opacity = 1, className }: BoxProps) {
  return (
    <g opacity={opacity} className={className}>
      <polygon points={pts([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h])} fill={left} stroke={stroke} strokeWidth={0.6} />
      <polygon points={pts([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h])} fill={right} stroke={stroke} strokeWidth={0.6} />
      <polygon points={pts([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])} fill={top} stroke={stroke} strokeWidth={0.6} />
    </g>
  );
}

/** A short line on the +x (right) face of a box, e.g. a server LED strip. */
function FaceStrip({ x, y0, y1, z, color, delay }: { x: number; y0: number; y1: number; z: number; color: string; delay: number }) {
  const [a, b] = [P([x, y0, z]), P([x, y1, z])];
  return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={1.6} strokeLinecap="round" className="led" style={{ animationDelay: `${delay}s` }} />;
}

// ---- primitives -------------------------------------------------------------

function Rack({ x, y, h, led = '#22d3ee' }: { x: number; y: number; h: number; led?: string }) {
  const rows = Math.floor(h / 9);
  return (
    <g>
      <IsoBox x={x} y={y} w={16} d={24} h={h} top="#475569" left="#273449" right="#1b2536" />
      {Array.from({ length: rows }, (_, i) => (
        <FaceStrip key={i} x={x + 16} y0={y + 4} y1={y + 12 + (i % 3) * 3} z={6 + i * 9} color={i % 4 === 3 ? '#f59e0b' : led} delay={(i * 0.37) % 1.4} />
      ))}
    </g>
  );
}

function Carton({ x, y, z = 0, s = 14 }: { x: number; y: number; z?: number; s?: number }) {
  return <IsoBox x={x} y={y} z={z} w={s} d={s} h={s * 0.8} top="#c8955f" left="#a8743f" right="#8c5f31" />;
}

function Desk({ x, y, screen = '#38bdf8', person = true }: { x: number; y: number; screen?: string; person?: boolean }) {
  const lamp = P([x + 26, y + 3, 24]);
  const head = P([x - 6, y + 9, 24]);
  return (
    <g>
      {person && <IsoBox x={x - 10} y={y + 5} w={8} d={8} h={14} top="#64748b" left="#475569" right="#334155" />}
      {person && <circle cx={head[0]} cy={head[1]} r={3.6} fill="#fcd9b6" stroke="#0b1220" strokeWidth={0.5} />}
      <IsoBox x={x} y={y} w={30} d={18} h={13} top="#8b6a4f" left="#5c4433" right="#4a3628" />
      <IsoBox x={x + 3} y={y + 3} w={2} d={12} h={10} z={13} top="#0f172a" left="#1e293b" right={screen} className="screen" />
      <circle cx={lamp[0]} cy={lamp[1]} r={2.4} fill="#fbbf24" className="lamp" />
    </g>
  );
}

function Gpu({ x, y, h, glow = '#a78bfa' }: { x: number; y: number; h: number; glow?: string }) {
  return (
    <g>
      <IsoBox x={x} y={y} w={22} d={22} h={h} top="#312e81" left="#1e1b4b" right="#17153a" />
      {[0.3, 0.55, 0.8].map((f, i) => (
        <FaceStrip key={i} x={x + 22} y0={y + 3} y1={y + 19} z={h * f} color={glow} delay={i * 0.25} />
      ))}
    </g>
  );
}

function Pipe({ from, to, color = '#22d3ee' }: { from: V3; to: V3; color?: string }) {
  const [a, b] = [P(from), P(to)];
  return <path d={`M${a[0]},${a[1]} L${b[0]},${b[1]}`} stroke={color} strokeWidth={2} strokeOpacity={0.8} fill="none" className="flow-dash" />;
}

function GlassPod() {
  return <IsoBox x={6} y={6} w={88} d={88} h={56} top="rgba(125,211,252,0.06)" left="rgba(125,211,252,0.10)" right="rgba(125,211,252,0.07)" stroke="rgba(125,211,252,0.55)" />;
}

function Core({ x, y, z }: { x: number; y: number; z: number }) {
  const [cx, cy] = P([x, y, z]);
  return (
    <g>
      <circle cx={cx} cy={cy} r={11} fill="url(#coreGlow)" className="core-pulse" />
      <circle cx={cx} cy={cy} r={5} fill="#ede9fe" />
    </g>
  );
}

// ---- floor plates -------------------------------------------------------------

const PLATE: Record<NodeLayer, { fill: string; line: string }> = {
  DATA: { fill: '#1e2530', line: '#2b3442' },
  AI_CONTROL: { fill: '#1a2236', line: 'rgba(34,211,238,0.35)' },
  BUSINESS_PRODUCT: { fill: '#332b27', line: '#41362f' },
};

function Plate({ layer }: { layer: NodeLayer }) {
  const p = PLATE[layer];
  const grid = [25, 50, 75];
  return (
    <g>
      <polygon points={pts([0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0])} fill={p.fill} stroke={p.line} strokeWidth={1.2} />
      {grid.map((g) => (
        <g key={g} stroke={p.line} strokeWidth={0.6}>
          <polyline points={pts([g, 0, 0], [g, 100, 0])} fill="none" />
          <polyline points={pts([0, g, 0], [100, g, 0])} fill="none" />
        </g>
      ))}
    </g>
  );
}

// ---- per-node compositions ------------------------------------------------------

const SCENES: Record<string, () => JSX.Element> = {
  data_raw_crm: () => (
    <>
      <Rack x={18} y={14} h={30} led="#64748b" />
      <Carton x={52} y={30} /><Carton x={52} y={50} /><Carton x={54} y={38} z={11} /><Carton x={30} y={62} s={12} />
    </>
  ),
  data_etl_pipeline: () => (
    <>
      <Rack x={16} y={12} h={44} />
      <Rack x={60} y={12} h={44} />
      <Pipe from={[32, 28, 30]} to={[60, 28, 30]} />
      <IsoBox x={24} y={60} w={46} d={14} h={6} top="#334155" left="#1e293b" right="#0f172a" />
      <Carton x={30} y={61} z={6} s={9} /><Carton x={50} y={61} z={6} s={9} />
    </>
  ),
  data_vector_store: () => (
    <>
      <Rack x={10} y={14} h={58} /><Rack x={36} y={14} h={58} led="#a78bfa" /><Rack x={62} y={14} h={58} />
      <Pipe from={[26, 50, 2]} to={[78, 50, 2]} color="#a78bfa" />
    </>
  ),
  data_pii_vault: () => {
    const [hx, hy] = P([46, 74, 22]);
    return (
      <>
        <IsoBox x={20} y={20} w={52} d={54} h={44} top="#64748b" left="#3f4b5e" right="#2f394a" />
        {/* vault door on the front-left face */}
        <polygon points={pts([30, 74, 8], [62, 74, 8], [62, 74, 36], [30, 74, 36])} fill="#1e293b" stroke="#fbbf24" strokeWidth={1.6} />
        <circle cx={hx} cy={hy} r={4} fill="none" stroke="#fbbf24" strokeWidth={1.6} className="core-pulse" />
        <FaceStrip x={72} y0={28} y1={66} z={38} color="#34d399" delay={0} />
      </>
    );
  },
  data_feedback_lake: () => (
    <>
      <Rack x={12} y={12} h={40} />
      <IsoBox x={36} y={30} w={52} d={52} h={18} top="#0e7490" left="#155e75" right="#164e63" />
      <polygon points={pts([40, 34, 18], [84, 34, 18], [84, 78, 18], [40, 78, 18])} fill="#22d3ee" opacity={0.45} className="lake-shimmer" />
    </>
  ),
  ai_frontier_wrapper: () => (
    <>
      <Gpu x={38} y={36} h={30} glow="#38bdf8" />
      <Pipe from={[49, 47, 30]} to={[49, 47, 52]} color="#38bdf8" />
      <GlassPod />
    </>
  ),
  ai_guardrails: () => (
    <>
      <Desk x={30} y={30} screen="#34d399" />
      <IsoBox x={62} y={56} w={14} d={14} h={26} top="#065f46" left="#064e3b" right="#022c22" />
      <FaceStrip x={76} y0={59} y1={67} z={20} color="#34d399" delay={0.2} />
      <GlassPod />
    </>
  ),
  ai_semantic_cache: () => (
    <>
      {[[22, 22], [50, 22], [22, 50], [50, 50]].map(([x, y], i) => (
        <IsoBox key={i} x={x} y={y} w={20} d={20} h={14 + (i % 2) * 8} top="#0891b2" left="#155e75" right="#164e63" className="cache-glow" />
      ))}
      <GlassPod />
    </>
  ),
  ai_fine_tuned_slm: () => (
    <>
      <Gpu x={18} y={30} h={44} /><Gpu x={56} y={30} h={44} />
      <Pipe from={[40, 36, 38]} to={[56, 36, 38]} color="#22d3ee" />
      <Pipe from={[40, 46, 20]} to={[56, 46, 20]} color="#22d3ee" />
      <GlassPod />
    </>
  ),
  ai_agent_orchestrator: () => (
    <>
      <IsoBox x={38} y={38} w={24} d={24} h={14} top="#4c1d95" left="#2e1065" right="#1e0b45" />
      <Core x={50} y={50} z={34} />
      {[[18, 26], [74, 30], [28, 76]].map(([x, y], i) => (
        <IsoBox key={i} x={x} y={y} w={10} d={10} h={10} top="#7c3aed" left="#5b21b6" right="#4c1d95" className="cache-glow" />
      ))}
      <GlassPod />
    </>
  ),
  biz_team_copilots: () => (<><Desk x={14} y={18} /><Desk x={50} y={52} /></>),
  biz_support_agent: () => (<><Desk x={14} y={20} screen="#34d399" /><Desk x={52} y={20} screen="#34d399" /><Desk x={34} y={58} screen="#34d399" /></>),
  biz_outbound_sdr: () => (<><Desk x={10} y={16} screen="#f472b6" /><Desk x={48} y={16} screen="#f472b6" /><Desk x={10} y={56} screen="#f472b6" /><Desk x={48} y={56} screen="#f472b6" person={false} /></>),
  biz_core_ai_feature: () => (
    <>
      <IsoBox x={4} y={18} w={4} d={64} h={40} top="#0f172a" left="#1e293b" right="#38bdf8" className="screen" />
      <IsoBox x={30} y={30} w={44} d={40} h={13} top="#8b6a4f" left="#5c4433" right="#4a3628" />
      {[[24, 36], [24, 58], [78, 40], [78, 62]].map(([x, y], i) => (
        <IsoBox key={i} x={x} y={y} w={6} d={6} h={12} top="#64748b" left="#475569" right="#334155" />
      ))}
    </>
  ),
  biz_flywheel_product: () => {
    const [cx, cy] = P([50, 50, 30]);
    return (
      <>
        <IsoBox x={28} y={28} w={44} d={44} h={13} top="#8b6a4f" left="#5c4433" right="#4a3628" />
        <ellipse cx={cx} cy={cy} rx={30} ry={15} fill="none" stroke="#34d399" strokeWidth={2.5} strokeDasharray="10 6" className="ring-spin" />
        <circle cx={cx} cy={cy - 2} r={5} fill="#a7f3d0" className="core-pulse" />
      </>
    );
  },
};

/**
 * Painted station art, if supplied: src/assets/stations/<nodeDefId>.webp (or .png), 400 x 410 px,
 * transparent, plate centre at (200, 280). See ART_SPEC.md. Missing files fall back to the SVG scenes.
 */
const RASTER: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/stations/*.{webp,png}', { eager: true, import: 'default', query: '?url' }) as Record<string, string>).map(
    ([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url],
  ),
);

export function StationArt({ defId, layer }: { defId: string; layer: NodeLayer }) {
  // If the painted sprite cannot load (dev server gone, network error), draw the vector station instead
  // of the browser's broken-image glyph.
  const [failed, setFailed] = useState<string | null>(null);
  const painted = RASTER[defId];
  if (painted && failed !== painted) {
    return <image href={painted} x={-100} y={-90} width={200} height={205} preserveAspectRatio="xMidYMid meet" onError={() => setFailed(painted)} />;
  }
  const Scene = SCENES[defId];
  return (
    <>
      <Plate layer={layer} />
      {Scene ? <Scene /> : <Rack x={40} y={40} h={30} />}
    </>
  );
}

// ---- failure overlays (screen coordinates inside the station viewBox) --------------

export function FireOverlay() {
  return (
    <g aria-hidden>
      {[0, 1, 2].map((i) => (
        <circle key={`s${i}`} cx={-6 + i * 8} cy={-30} r={7} fill="#94a3b8" className="smoke" style={{ animationDelay: `${i * 0.6}s` }} />
      ))}
      {[[-14, -10], [10, -18], [0, 0], [18, -4]].map(([x, y], i) => (
        <path key={`k${i}`} d={`M${x},${y} l4,-6 l-3,1 l5,-8`} stroke={i % 2 ? '#fb923c' : '#f43f5e'} strokeWidth={1.8} fill="none" className="spark" style={{ animationDelay: `${i * 0.13}s` }} />
      ))}
      <circle cx={0} cy={-64} r={5} fill="#ef4444" className="beacon" />
      <circle cx={0} cy={-64} r={2.5} fill="#fecaca" />
      {/* engineer with extinguisher */}
      <g transform="translate(70 62)">
        <rect x={-3} y={0} width={2.4} height={9} fill="#1e293b" /><rect x={1} y={0} width={2.4} height={9} fill="#1e293b" />
        <rect x={-4} y={-11} width={8} height={12} rx={2} fill="#f97316" />
        <circle cx={0} cy={-15} r={3.6} fill="#fcd9b6" />
        <path d="M-4.5,-16.5 a4.5,4 0 0 1 9,0 z" fill="#facc15" />
        <rect x={-10} y={-8} width={4} height={9} rx={1.5} fill="#dc2626" />
        <path d="M-10,-8 Q-22,-20 -34,-26" stroke="#f1f5f9" strokeWidth={3} strokeLinecap="round" fill="none" className="spray" />
      </g>
    </g>
  );
}

export function CratesOverlay() {
  return (
    <g aria-hidden>
      <g transform="translate(-70 46)">
        <IsoBox x={0} y={0} w={11} d={11} h={9} top="#f59e0b" left="#b45309" right="#92400e" />
        <IsoBox x={0} y={12} w={11} d={11} h={9} top="#ef4444" left="#b91c1c" right="#991b1b" />
        <IsoBox x={0} y={6} z={9} w={11} d={11} h={9} top="#fbbf24" left="#d97706" right="#b45309" />
      </g>
      <g transform="translate(-84 8)" className="caution">
        <polygon points="0,-12 11,8 -11,8" fill="#facc15" stroke="#0b1220" strokeWidth={1} />
        <rect x={-1} y={-5} width={2} height={7} fill="#0b1220" /><rect x={-1} y={4} width={2} height={2} fill="#0b1220" />
      </g>
    </g>
  );
}

/** Shared SVG defs (gradients). Rendered once per station svg; ids are identical so duplicates are harmless. */
export function SpriteDefs() {
  return (
    <defs>
      <radialGradient id="coreGlow">
        <stop offset="0%" stopColor="#c4b5fd" />
        <stop offset="60%" stopColor="#7c3aed" stopOpacity={0.7} />
        <stop offset="100%" stopColor="#7c3aed" stopOpacity={0} />
      </radialGradient>
    </defs>
  );
}

export const STATION_VIEWBOX = '-100 -90 200 205';
