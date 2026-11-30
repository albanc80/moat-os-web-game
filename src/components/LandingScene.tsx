import { getNodeDef } from '../data/nodeCatalog';
import type { NodeLayer } from '../types/game';
import { ROOM_TEX } from './roomTextures';
import { StationArt } from './StationSprites';
import { iso, ISO_MATRIX, type Point } from './visuals';

/**
 * Start-screen hero: a corner of the office, built from the same pieces as the game's floor
 * (isometric projection, painted floor and wall textures, station art, cables and status pills).
 * Floor-plan units throughout; a station plate is 100 x 100 and StationArt puts its centre at local (0, 50).
 */
const PLATE = 100;
const GAP = 60;
const ROOM = { x0: -100, x1: 2 * (PLATE + GAP) + 100, y0: -150, y1: 110 };
const WALL = 105;
const SLAB = 14;

type Pill = { status: string; dot: string; risk?: string };
const STATIONS: { id: string; layer: NodeLayer; pill: Pill }[] = [
  { id: 'data_raw_crm', layer: 'DATA', pill: { status: 'Optimal', dot: '#34D399' } },
  { id: 'ai_frontier_wrapper', layer: 'AI_CONTROL', pill: { status: 'Hallucinating', dot: '#F43F5E', risk: 'Risk 0.56 ▲ INCIDENT' } },
  { id: 'biz_support_agent', layer: 'BUSINESS_PRODUCT', pill: { status: 'Optimal', dot: '#34D399' } },
];

const C = 0.866;
const S = 0.5;
/** Vertical wall plane at y = Y: local (x, z) with z = height above the floor. */
const wallAtY = (Y: number) => `matrix(${C} ${S} 0 -1 ${-C * Y} ${S * Y})`;
/** Vertical wall plane at x = X: local (y, z). */
const wallAtX = (X: number) => `matrix(${-C} ${S} 0 -1 ${C * X} ${S * X})`;
const pts = (ps: Point[]) => ps.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
const down = (p: Point, d: number): Point => ({ x: p.x, y: p.y + d });

function StatusPill({ at, name, pill }: { at: Point; name: string; pill: Pill }) {
  const label = `${pill.status} · ${name}`;
  const w = label.length * 7.9 + 34; // ponytail: width from character count; fine for this fixed copy
  return (
    <g transform={`translate(${at.x} ${at.y})`}>
      <rect x={-w / 2} y={-14} width={w} height={28} rx={14} fill="#0F172A" stroke={pill.dot} strokeOpacity={0.7} />
      <circle cx={-w / 2 + 15} cy={0} r={5} fill={pill.dot} />
      <text x={-w / 2 + 27} y={5} fontSize={14} fontWeight={600} fill="#E2E8F0">
        {label}
      </text>
      {pill.risk && (
        <g transform="translate(0 32)">
          <rect x={-80} y={-13} width={160} height={26} rx={5} fill="#4C0519" stroke="#F43F5E" />
          <text x={0} y={5} fontSize={13.5} fontWeight={700} fill="#FECDD3" textAnchor="middle" className="num">
            {pill.risk}
          </text>
        </g>
      )}
    </g>
  );
}

function Cable({ from, to, glitch, animate }: { from: Point; to: Point; glitch: boolean; animate: boolean }) {
  const d = `M${from.x},${from.y} L${to.x},${to.y}`;
  const core = glitch ? '#F43F5E' : '#22D3EE';
  return (
    <g aria-hidden>
      <path d={d} stroke={core} strokeWidth={11} strokeOpacity={0.18} strokeLinecap="round" />
      <path d={d} stroke="#0F172A" strokeWidth={6} strokeLinecap="round" />
      <path d={d} stroke={core} strokeWidth={2.5} className={glitch && animate ? 'glitch-core' : undefined} />
      {animate &&
        [0, 1].map((i) => (
          <circle key={i} r={3.5} fill={glitch ? '#FDA4AF' : '#A5F3FC'}>
            <animateMotion dur={glitch ? '0.9s' : '1.8s'} begin={`${i * 0.9}s`} repeatCount="indefinite" path={d} />
          </circle>
        ))}
    </g>
  );
}

export default function LandingScene() {
  const animate = typeof window === 'undefined' || !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const centres = STATIONS.map((_, i) => iso({ x: i * (PLATE + GAP), y: 0 }));
  const corner = (x: number, y: number) => iso({ x, y });
  const { x0, x1, y0, y1 } = ROOM;
  // Screen bounds: left wall top-left to the slab's front corner.
  const minX = corner(x0, y1).x - 8;
  const maxX = corner(x1, y0).x + 8;
  const minY = corner(x0, y0).y - WALL - 8;
  const maxY = corner(x1, y1).y + SLAB + 12;
  const wallTex = ROOM_TEX['wall-loft'];
  const floorTex = ROOM_TEX['floor-product'];
  const dataTex = ROOM_TEX['floor-data'];
  const dataEnd = (PLATE + GAP) / 2;

  return (
    <svg
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      className="h-auto w-full drop-shadow-[0_18px_24px_rgba(15,23,42,0.18)]"
      role="img"
      aria-label="A corner of the startup office: a CRM data rack feeds a frontier LLM wrapper that is hallucinating, which feeds a support agent desk."
    >
      <defs>
        <pattern id="ls-wood" width={160} height={160} patternUnits="userSpaceOnUse">
          {floorTex ? <image href={floorTex} width={160} height={160} preserveAspectRatio="none" /> : <rect width={160} height={160} fill="#B9824A" />}
        </pattern>
        <pattern id="ls-concrete" width={192} height={192} patternUnits="userSpaceOnUse">
          {dataTex ? <image href={dataTex} width={192} height={192} preserveAspectRatio="none" /> : <rect width={192} height={192} fill="#3A4250" />}
        </pattern>
        {/* Wall planes flip y (height grows upward), so the texture is flipped back to stay upright. */}
        <pattern id="ls-brick" width={(WALL * 7) / 3} height={WALL} patternUnits="userSpaceOnUse" patternTransform="scale(1 -1)">
          {wallTex ? <image href={wallTex} width={(WALL * 7) / 3} height={WALL} preserveAspectRatio="none" /> : <rect width={(WALL * 7) / 3} height={WALL} fill="#9A4A2C" />}
        </pattern>
      </defs>

      {/* back walls */}
      <g transform={wallAtX(x0)}>
        <rect x={y0} y={0} width={y1 - y0} height={WALL} fill="url(#ls-brick)" />
        <rect x={y0} y={0} width={y1 - y0} height={WALL} fill="#0F172A" opacity={0.18} />
      </g>
      <g transform={wallAtY(y0)}>
        <rect x={x0} y={0} width={x1 - x0} height={WALL} fill="url(#ls-brick)" />
      </g>
      <polygon points={pts([corner(x0, y1), corner(x0, y0), corner(x1, y0)].map((p) => down(p, -WALL)))} fill="none" stroke="#1F2937" strokeWidth={5} strokeLinejoin="round" />

      {/* floor slab: front faces, then the floor itself (concrete server corner, wood elsewhere) */}
      <polygon points={pts([corner(x0, y1), corner(x1, y1), down(corner(x1, y1), SLAB), down(corner(x0, y1), SLAB)])} fill="#6F5238" />
      <polygon points={pts([corner(x1, y0), corner(x1, y1), down(corner(x1, y1), SLAB), down(corner(x1, y0), SLAB)])} fill="#8B6B4A" />
      <g transform={ISO_MATRIX}>
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#ls-wood)" />
        <rect x={x0} y={y0} width={dataEnd - x0} height={y1 - y0} fill="url(#ls-concrete)" />
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="#1F2937" strokeOpacity={0.35} strokeWidth={2} />
      </g>

      {/* cables run port to port along the floor axis, like the game's routed conduits */}
      {centres.slice(1).map((_, i) => (
        <Cable
          key={i}
          from={iso({ x: i * (PLATE + GAP) + PLATE / 2, y: 0 })}
          to={iso({ x: (i + 1) * (PLATE + GAP) - PLATE / 2, y: 0 })}
          glitch={i === 1}
          animate={animate}
        />
      ))}

      {STATIONS.map((s, i) => (
        <g key={s.id} transform={`translate(${centres[i].x} ${centres[i].y - PLATE / 2})`}>
          <StationArt defId={s.id} layer={s.layer} />
        </g>
      ))}
      {STATIONS.map((s, i) => (
        <StatusPill key={s.id} at={{ x: centres[i].x, y: centres[i].y - 165 + (i % 2) * 22 }} name={getNodeDef(s.id).name} pill={s.pill} />
      ))}
    </svg>
  );
}
