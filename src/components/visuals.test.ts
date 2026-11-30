import { describe, expect, it } from 'vitest';
import { cableMode, floorBounds, fromIso, iso, nearestSlot, officeTier, project, routeCables, settleOnSlots, SLOT_PITCH, stationFloorPos, stationFx, stationPorts, stationScreenPos, unproject, WALL_H, zoneSlot, ZONES, type Point, type Rotation } from './visuals';

describe('visual rules', () => {
  it('maps ARR to office tiers at the spec milestones', () => {
    expect(officeTier(499_999)).toBe('GARAGE');
    expect(officeTier(500_000)).toBe('LOFT');
    expect(officeTier(2_000_000)).toBe('LOFT');
    expect(officeTier(2_000_001)).toBe('HQ');
  });

  it('shows fire for hallucination or incident-level risk, crates for bottlenecks, hazard for commoditized', () => {
    expect(stationFx('HALLUCINATING', 0.2).fire).toBe(true);
    expect(stationFx('OPTIMAL', 0.56).fire).toBe(true);
    expect(stationFx('OPTIMAL', 0.55).fire).toBe(false);
    expect(stationFx('BOTTLENECKED', null)).toEqual({ fire: false, crates: true, hazard: false });
    expect(stationFx('COMMODITIZED', 0.1)).toEqual({ fire: false, crates: false, hazard: true });
  });

  it('picks cable mode: glitch beats backlog beats optimal', () => {
    expect(cableMode('HALLUCINATING', false, 'BOTTLENECKED')).toBe('glitch');
    expect(cableMode('OPTIMAL', true, 'OPTIMAL')).toBe('glitch');
    expect(cableMode('OPTIMAL', false, 'BOTTLENECKED')).toBe('backlog');
    expect(cableMode('OPTIMAL', false, 'COMMODITIZED')).toBe('optimal');
  });

  it('auto-places stations inside their room without overlapping', () => {
    const first = zoneSlot('AI_CONTROL', []);
    const zone = ZONES.find((z) => z.layer === 'AI_CONTROL')!;
    expect(first.x).toBeGreaterThanOrEqual(zone.x);
    expect(first.x).toBeLessThan(zone.x + zone.width);
    const second = zoneSlot('AI_CONTROL', [{ position: first }]);
    expect(second).not.toEqual(first);
  });

  it('snaps a dropped station to the nearest free slot, never onto another station', () => {
    const a = { instanceId: 'a', position: zoneSlot('DATA', []) };
    const taken = nearestSlot({ x: a.position.x + 10, y: a.position.y + 5 }, [a]);
    expect(taken).not.toEqual(a.position); // its own slot is occupied
    expect(Math.hypot(taken.x - a.position.x, taken.y - a.position.y)).toBeCloseTo(SLOT_PITCH, 5); // the neighbouring slot
    expect(nearestSlot({ x: a.position.x + 10, y: a.position.y }, [a], 'a')).toEqual(a.position); // dragging a back onto itself
  });

  it('keeps on-slot stations in place and moves legacy or clashing ones into their own room', () => {
    const slot = zoneSlot('AI_CONTROL', []);
    const nodes = [
      { instanceId: 'ok', nodeDefId: 'ai_guardrails', position: slot },
      { instanceId: 'dup', nodeDefId: 'ai_semantic_cache', position: slot }, // same slot
      { instanceId: 'old', nodeDefId: 'biz_support_agent', position: { x: 1337, y: -160 } }, // pre-isometric save
    ];
    const [ok, dup, old] = settleOnSlots(nodes);
    expect(ok.position).toEqual(slot);
    expect(dup.position).not.toEqual(slot);
    const product = ZONES.find((z) => z.layer === 'BUSINESS_PRODUCT')!;
    expect(old.position.x).toBeGreaterThanOrEqual(product.x);
    expect(old.position.x).toBeLessThan(product.x + product.width);
  });

  it('projects floor plan to screen and back, and keeps a station plate on its tile', () => {
    const p = { x: 123, y: 456 };
    const back = fromIso(iso(p));
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
    const tile = { x: 210, y: 370 };
    const f = stationFloorPos(stationScreenPos(tile));
    expect(f.x).toBeCloseTo(tile.x, 6);
    expect(f.y).toBeCloseTo(tile.y, 6);
  });

  it('grows the room toward the viewer when stations sit beyond it, keeping walls and slab in the screen box', () => {
    const base = floorBounds([]);
    const grown = floorBounds([{ position: { x: 50, y: base.plan.h + 300 } }]);
    expect(grown.plan.h).toBeGreaterThan(base.plan.h);
    expect(grown.plan.w).toBe(base.plan.w);
    expect(base.screen.y).toBeLessThanOrEqual(iso({ x: 0, y: 0 }).y - WALL_H); // wall tops inside the box
  });
});

describe('camera rotation', () => {
  const rots: Rotation[] = [0, 1, 2, 3];
  const close = (a: Point, b: Point) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6);

  it('round-trips floor plan ↔ screen and station tiles in every quarter turn', () => {
    for (const rot of rots) {
      const view = floorBounds([], rot).view;
      close(unproject(project({ x: 123, y: 45 }, view), view), { x: 123, y: 45 });
      const tile = { x: 370, y: 210 };
      close(stationFloorPos(stationScreenPos(tile, view), view), tile);
    }
  });

  it('starts and ends each routed cable on the turned stations’ ports', () => {
    const a = { instanceId: 'a', position: { x: 50, y: 50 } };
    const b = { instanceId: 'b', position: { x: 370, y: 210 } };
    for (const rot of rots) {
      const view = floorBounds([a, b], rot).view;
      const route = routeCables([a, b], [{ id: 'e', sourceInstanceId: 'a', targetInstanceId: 'b' }], view).e!;
      const ports = stationPorts(view);
      const sa = stationScreenPos(a.position, view), sb = stationScreenPos(b.position, view);
      close(route[0], { x: sa.x + ports.out.x, y: sa.y + ports.out.y });
      close(route[route.length - 1], { x: sb.x + ports.in.x, y: sb.y + ports.in.y });
    }
  });

  it('turning the camera moves the Data room around the screen, inside the same-sized room box', () => {
    const side = (rot: Rotation) => {
      const b = floorBounds([], rot);
      const data = project({ x: 50, y: b.plan.h / 2 }, b.view), product = project({ x: b.plan.w - 50, y: b.plan.h / 2 }, b.view);
      return { dataLeftOfProduct: data.x < product.x, box: b.screen };
    };
    expect(side(0).dataLeftOfProduct).toBe(true);
    expect(side(2).dataLeftOfProduct).toBe(false);
    expect(side(2).box.w).toBeCloseTo(side(0).box.w); // an isometric box is (w + h) * cos30 wide in every turn
  });
});
