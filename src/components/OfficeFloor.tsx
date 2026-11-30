import { ViewportPortal } from '@xyflow/react';
import { memo, type ReactNode } from 'react';
import { ROOM_TEX } from './roomTextures';
import { project, projectDir, projectMatrix, SLAB_H, WALL_H, ZONES, type FloorBounds, type OfficeTier, type Point, type View } from './visuals';

/**
 * The office as an isometric 3D room: floor slab with three rooms (Data → AI → Product), two back
 * walls dressed by office tier, a glass server-room partition and painted room names. Drawn in flow
 * coordinates (ViewportPortal) so it pans and zooms with the stations; floor shapes are authored in
 * floor-plan units and projected through the camera (projectMatrix), walls in their own plane matrices.
 * When the camera turns, the two room sides facing away from it become the back walls.
 *
 * Painted textures (roomTextures.ts) replace the procedural ones when present; walls tile at 350 x WALL_H.
 */
const TEX = ROOM_TEX;

/** Floor-plan point at height z, as an SVG polygon coordinate. */
const pt = (v: View, x: number, y: number, z = 0) => {
  const p = project({ x, y }, v);
  return `${p.x.toFixed(1)},${(p.y - z).toFixed(1)}`;
};
/** Vertical plane standing on the floor-plan line from `a` along unit direction `d`: local (u, height) → screen. */
const plane = (v: View, a: Point, d: Point) => {
  const o = project(a, v);
  const e = projectDir(d, v);
  return `matrix(${e.x} ${e.y} 0 -1 ${o.x} ${o.y})`;
};

const TIER_FLOOR: Record<OfficeTier, { ai: string; product: string }> = {
  GARAGE: { ai: 'url(#f-concrete)', product: 'url(#f-concrete)' },
  LOFT: { ai: 'url(#f-wood)', product: 'url(#f-wood)' },
  HQ: { ai: 'url(#f-polished)', product: 'url(#f-wood)' },
};

function texPattern(id: string, tex: string | undefined, w: number, h: number, fallback: ReactNode) {
  return (
    // Wall planes flip y (height grows upward), so wall textures are flipped back to stay upright.
    <pattern id={id} width={w} height={h} patternUnits="userSpaceOnUse" patternTransform={id.startsWith('w-') ? 'scale(1 -1)' : undefined}>
      {tex ? <image href={tex} width={w} height={h} preserveAspectRatio="none" /> : fallback}
    </pattern>
  );
}

/** Pattern repeat in floor-plan units: a painted tile is sized so its tiles and planks read at real-world scale. */
const floorRepeat = (key: string, painted: number, w: number, h: number): [number, number] => (TEX[key] ? [painted, painted] : [w, h]);

function Patterns({ tier }: { tier: OfficeTier }) {
  const wall = TEX[`wall-${tier.toLowerCase()}`];
  return (
    <defs>
      {texPattern('f-concrete', TEX['floor-data'], ...floorRepeat('floor-data', 192, 48, 48), (
        <>
          <rect width="48" height="48" fill="#3a4250" />
          <path d="M0 0 H48 M0 0 V48" stroke="#2c333e" strokeWidth="2" />
          <rect x="6" y="9" width="10" height="4" fill="#424b5a" opacity="0.6" />
        </>
      ))}
      {texPattern('f-wood', TEX['floor-product'], ...floorRepeat('floor-product', 160, 120, 24), (
        <>
          <rect width="120" height="12" fill="#a8743f" />
          <rect y="12" width="120" height="12" fill="#b9824a" />
          <path d="M0 0 H120 M0 12 H120 M70 0 V12 M20 12 V24 M100 12 V24" stroke="#7c5430" strokeWidth="1" />
        </>
      ))}
      {texPattern('f-polished', TEX['floor-ai'], ...floorRepeat('floor-ai', 192, 64, 64), (
        <>
          <rect width="64" height="64" fill="#cfd8e3" />
          <path d="M0 0 H64 M0 0 V64" stroke="#b6c2d1" strokeWidth="1.5" />
        </>
      ))}
      {texPattern('w-skin', wall, wall ? (WALL_H * 7) / 3 : 36, wall ? WALL_H : 16, (
        tier === 'HQ' ? (
          <rect width="36" height="16" fill="#1e293b" />
        ) : (
          <>
            <rect width="36" height="16" fill="#9a4a2c" />
            <path d="M0 8 H36 M18 0 V8 M0 8 V16 M36 8 V16" stroke="#6e3119" strokeWidth="2" />
          </>
        )
      ))}
      <linearGradient id="g-glass" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#bae6fd" stopOpacity={0.45} />
        <stop offset="1" stopColor="#7dd3fc" stopOpacity={0.12} />
      </linearGradient>
      <linearGradient id="g-sky" x1="0" x2="0" y1="1" y2="0">
        <stop offset="0" stopColor="#38bdf8" stopOpacity={0.55} />
        <stop offset="1" stopColor="#0c4a6e" stopOpacity={0.9} />
      </linearGradient>
    </defs>
  );
}

/** Upright decor sprite standing on floor-plan point (x, y). */
function Plant({ x, y, view }: { x: number; y: number; view: View }) {
  const p = project({ x, y }, view);
  return (
    <g transform={`translate(${p.x} ${p.y})`}>
      <ellipse cx={0} cy={2} rx={16} ry={7} fill="rgba(15,23,42,0.25)" />
      <path d="M-11 -2 L11 -2 L8 -18 L-8 -18 Z" fill="#e2e8f0" stroke="#94a3b8" />
      <circle cx={-7} cy={-28} r={10} fill="#15803d" /><circle cx={7} cy={-30} r={10} fill="#16a34a" /><circle cx={0} cy={-40} r={10} fill="#22c55e" />
    </g>
  );
}

/** Windows and wall dressing on a long (along-x) wall, in its (x, z) plane (z grows downward from the top here). */
function WallADecor({ tier, w }: { tier: OfficeTier; w: number }) {
  const from = ZONES[1].x + 30;
  if (tier === 'HQ') {
    if (TEX['wall-hq']) return null; // the painted HQ wall already shows the windows and skyline
    const panes = Math.floor((w - from) / 90);
    return (
      <g>
        {Array.from({ length: panes }, (_, i) => (
          <g key={i}>
            <rect x={from + i * 90} y={12} width={80} height={WALL_H - 30} fill="url(#g-sky)" stroke="#cbd5e1" strokeWidth={3} />
            {[0, 1, 2].map((k) => (
              <rect key={k} x={from + i * 90 + 8 + k * 24} y={12} width={14} height={30 + ((i * 3 + k * 5) % 50)} fill="#0f172a" opacity={0.55} />
            ))}
          </g>
        ))}
      </g>
    );
  }
  const windows = Math.floor((w - from - 200) / 140);
  return (
    <g>
      {/* whiteboard with a growth chart (loft) or a tool pegboard (garage) */}
      <rect x={from} y={30} width={150} height={80} rx={3} fill={tier === 'LOFT' ? '#f8fafc' : '#c08b5c'} stroke="#475569" strokeWidth={3} />
      {tier === 'LOFT' ? (
        <path d={`M${from + 14} 92 q30 -30 60 -10 t66 -26`} stroke="#2563eb" strokeWidth={3} fill="none" />
      ) : (
        [0, 1, 2, 3].map((k) => <circle key={k} cx={from + 25 + k * 33} cy={70} r={6} fill="#57534e" />)
      )}
      {Array.from({ length: Math.max(0, windows) }, (_, i) => (
        <g key={i}>
          <rect x={from + 200 + i * 140} y={22} width={100} height={92} fill="#e0f2fe" stroke="#f1f5f9" strokeWidth={6} />
          <path d={`M${from + 250 + i * 140} 22 V114 M${from + 200 + i * 140} 68 H${from + 300 + i * 140}`} stroke="#f1f5f9" strokeWidth={4} />
        </g>
      ))}
    </g>
  );
}

type Side = { along: 'x' | 'y'; a: Point; d: Point; len: number; out: Point; data: boolean };

function OfficeFloor({ tier, bounds }: { tier: OfficeTier; bounds: FloorBounds }) {
  const { plan, screen, view } = bounds;
  const W = plan.w;
  const H = plan.h;
  const floor = TIER_FLOOR[tier];
  const zoneFill = ['url(#f-concrete)', floor.ai, floor.product];
  const dataEnd = ZONES[1].x;
  const pipeZ = WALL_H - 16;
  const P = (x: number, y: number, z = 0) => pt(view, x, y, z);
  // The room's four sides; `data` marks the side that is entirely the Data room.
  const sides: Side[] = [
    { along: 'x', a: { x: 0, y: 0 }, d: { x: 1, y: 0 }, len: W, out: { x: 0, y: -1 }, data: false },
    { along: 'x', a: { x: 0, y: H }, d: { x: 1, y: 0 }, len: W, out: { x: 0, y: 1 }, data: false },
    { along: 'y', a: { x: 0, y: 0 }, d: { x: 0, y: 1 }, len: H, out: { x: -1, y: 0 }, data: true },
    { along: 'y', a: { x: W, y: 0 }, d: { x: 0, y: 1 }, len: H, out: { x: 1, y: 0 }, data: false },
  ];
  // A side is a back wall when its outside faces away from the camera (up the screen).
  const isBack = (sd: Side) => projectDir(sd.out, view).y < 0;
  const back = sides.filter(isBack);
  const front = sides.filter((sd) => !isBack(sd));
  const end = (sd: Side) => ({ x: sd.a.x + sd.d.x * sd.len, y: sd.a.y + sd.d.y * sd.len });
  const same = (p: Point, q: Point) => p.x === q.x && p.y === q.y;
  // The two back walls meet at one corner; the duct runs along both, out from it.
  const corner = [back[0].a, end(back[0])].find((p) => same(p, back[1].a) || same(p, end(back[1])))!;
  const farEnd = (sd: Side) => {
    const far = same(sd.a, corner) ? end(sd) : sd.a;
    const dx = Math.sign(corner.x - far.x) * 20, dy = Math.sign(corner.y - far.y) * 20;
    return { x: far.x + dx, y: far.y + dy };
  };
  const duct = [farEnd(back[0]), corner, farEnd(back[1])];
  const ductPts = (z: number) => duct.map((q) => P(q.x, q.y, z)).join(' ');

  return (
    <ViewportPortal>
      <svg
        width={screen.w}
        height={screen.h}
        viewBox={`${screen.x} ${screen.y} ${screen.w} ${screen.h}`}
        style={{ position: 'absolute', transform: `translate(${screen.x}px, ${screen.y}px)`, pointerEvents: 'none', zIndex: -1 }}
        aria-hidden
      >
        <Patterns tier={tier} />
        {/* soft shadow and the slab's front faces (the two sides facing the camera) */}
        <polygon points={[P(0, 0), P(W, 0), P(W, H), P(0, H)].join(' ')} fill="rgba(15,23,42,0.18)" transform="translate(10 18)" />
        {front.map((sd, i) => {
          const b = end(sd);
          const face = (from: Point, to: Point, fill: string, key: string) => (
            <polygon key={key} points={`${P(from.x, from.y)} ${P(to.x, to.y)} ${P(to.x, to.y, -SLAB_H)} ${P(from.x, from.y, -SLAB_H)}`} fill={fill} />
          );
          if (sd.along === 'y') return face(sd.a, b, sd.data ? '#374151' : '#55391f', `f${i}`);
          return (
            <g key={`f${i}`}>
              {face(sd.a, b, '#6b4a2f', 'wood')}
              {face(sd.a, { x: dataEnd, y: sd.a.y }, '#4b5563', 'data')}
            </g>
          );
        })}
        {/* floor, authored top-down and projected through the camera */}
        <g transform={projectMatrix(view)}>
          {ZONES.map((z, i) => (
            <rect key={z.layer} x={z.x} y={0} width={i === ZONES.length - 1 ? W - z.x : z.width} height={H} fill={zoneFill[i]} />
          ))}
          {/* room seams and painted names near the front edge */}
          {ZONES.slice(1).map((z) => <rect key={z.layer} x={z.x - 3} y={0} width={6} height={H} fill="#1f2937" opacity={0.55} />)}
          {ZONES.map((z, i) => {
            const width = i === ZONES.length - 1 ? W - z.x : z.width;
            const cx = z.x + width / 2;
            return (
              <g key={z.layer}>
                <rect x={z.x + 24} y={H - 46} width={width - 48} height={34} rx={4} fill="none" stroke="#facc15" strokeOpacity={0.55} strokeWidth={3} strokeDasharray="14 9" />
                <text x={cx} y={H - 22} textAnchor="middle" fontSize={17} letterSpacing={4} fontWeight={800} fill="#facc15" fillOpacity={0.75} fontFamily="ui-sans-serif, system-ui">{z.label}</text>
              </g>
            );
          })}
          <rect x={0} y={0} width={W} height={H} fill="none" stroke="#1e293b" strokeWidth={3} />
        </g>
        {/* back walls: dark server-room wall along the Data room, tier-dressed walls elsewhere.
            In a wall plane, local y is height above the floor (0 = floor, WALL_H = top). */}
        {back.map((sd, i) => (
          <g key={`w${i}`} transform={plane(view, sd.a, sd.d)}>
            {sd.along === 'y' ? (
              <>
                <rect x={0} y={0} width={sd.len} height={WALL_H} fill="#3f4652" />
                <rect x={0} y={0} width={sd.len} height={WALL_H} fill="url(#w-skin)" opacity={!sd.data ? 1 : tier === 'HQ' ? 0.35 : 0.55} />
              </>
            ) : (
              <>
                <rect x={0} y={0} width={dataEnd} height={WALL_H} fill="#3f4652" />
                <rect x={dataEnd} y={0} width={sd.len - dataEnd} height={WALL_H} fill="url(#w-skin)" />
                {/* decor is authored with y measured down from the wall top; flip it into the plane so it reads upright */}
                <g transform={`matrix(1 0 0 -1 0 ${WALL_H})`}>
                  <WallADecor tier={tier} w={sd.len} />
                </g>
              </>
            )}
            <rect x={0} y={0} width={sd.len} height={8} fill="#1f2937" />
          </g>
        ))}
        {/* wall top caps, 12 units thick on the outside, overlapping at the corner */}
        {back.map((sd, i) => {
          const b = end(sd);
          const a0 = { x: sd.a.x - sd.d.x * 12, y: sd.a.y - sd.d.y * 12 };
          const b0 = { x: b.x + sd.d.x * 12, y: b.y + sd.d.y * 12 };
          const o = (q: Point) => ({ x: q.x + sd.out.x * 12, y: q.y + sd.out.y * 12 });
          const ring = [a0, b0, o(b0), o(a0)].map((q) => P(q.x, q.y, WALL_H)).join(' ');
          return <polygon key={`c${i}`} points={ring} fill={sd.along === 'x' ? '#1f2937' : '#273244'} />;
        })}
        {/* exposed duct running along both back walls (loft and garage) */}
        {tier !== 'HQ' && (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <polyline points={ductPts(pipeZ)} stroke="#6b7280" strokeWidth={14} />
            <polyline points={ductPts(pipeZ + 3)} stroke="#9ca3af" strokeWidth={4} />
          </g>
        )}
        {/* glass partition around the server room */}
        <g transform={plane(view, { x: dataEnd, y: 0 }, { x: 0, y: 1 })}>
          <rect x={0} y={0} width={H} height={96} fill="url(#g-glass)" stroke="#7dd3fc" strokeOpacity={0.7} strokeWidth={2} />
          {Array.from({ length: Math.floor(H / 80) }, (_, i) => (
            <rect key={i} x={(i + 1) * 80} y={0} width={3} height={96} fill="#e2e8f0" opacity={0.7} />
          ))}
          <rect x={0} y={92} width={H} height={4} fill="#e2e8f0" opacity={0.8} />
        </g>
        {/* a little life on the floor */}
        <Plant view={view} x={W - 26} y={24} />
        <Plant view={view} x={dataEnd + 24} y={H - 24} />
        {tier !== 'GARAGE' && <Plant view={view} x={W - 26} y={H - 70} />}
      </svg>
    </ViewportPortal>
  );
}

export default memo(OfficeFloor);
