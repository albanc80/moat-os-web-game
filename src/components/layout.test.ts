import { describe, expect, it } from 'vitest';
import { fromIso, placeBadges, routeCables, TILE, zoneSlot, type Point } from './visuals';

const station = (instanceId: string, x: number, y: number) => ({ instanceId, position: { x, y } });

/** True if any segment of the (screen) route, mapped back to the floor plan, passes over the station's tile. */
function crossesTile(route: Point[], s: { position: Point }): boolean {
  const plan = route.map(fromIso);
  const box = { x0: s.position.x, x1: s.position.x + TILE, y0: s.position.y, y1: s.position.y + TILE };
  for (let i = 1; i < plan.length; i++) {
    const a = plan[i - 1], b = plan[i];
    const [xa, xb] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [ya, yb] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    if (xa < box.x1 - 1e-6 && xb > box.x0 + 1e-6 && ya < box.y1 - 1e-6 && yb > box.y0 + 1e-6) return true;
  }
  return false;
}

describe('board layout', () => {
  it('routes a cable around a station standing between source and target, along the floor axes', () => {
    const a = station('a', 0, 0);
    const blocker = station('b', 200, 0);
    const c = station('c', 400, 0);
    const route = routeCables([a, blocker, c], [{ id: 'e', sourceInstanceId: 'a', targetInstanceId: 'c' }]).e!;
    expect(route).not.toBeNull();
    const plan = route.map(fromIso);
    expect(plan[0].x).toBeCloseTo(TILE, 6); // leaves the source's downstream edge...
    expect(plan[0].y).toBeCloseTo(TILE / 2, 6); // ...at its middle
    expect(plan.at(-1)!.x).toBeCloseTo(400, 6); // enters the target's upstream edge
    expect(crossesTile(route, blocker)).toBe(false);
    for (let i = 1; i < plan.length; i++) {
      const p = plan[i - 1], q = plan[i];
      expect(Math.abs(p.x - q.x) < 1e-6 || Math.abs(p.y - q.y) < 1e-6).toBe(true); // floor-axis segments only
    }
  });

  it('keeps a direct route straight when nothing is in the way', () => {
    const route = routeCables([station('a', 0, 0), station('c', 300, 0)], [{ id: 'e', sourceInstanceId: 'a', targetInstanceId: 'c' }]).e!;
    expect(route).toHaveLength(2);
  });

  it('moves a name badge under its station when the spot above is taken by a neighbour', () => {
    const upper = station('u', 0, 0);
    const lower = station('l', 0, 200); // its badge strip would sit on the art of "u"
    const loner = station('x', 600, 0);
    expect(placeBadges([upper, lower, loner])).toEqual({ u: 'top', l: 'bottom', x: 'top' });
  });

  it('gives every room its own slots', () => {
    expect(zoneSlot('DATA', [])).not.toEqual(zoneSlot('AI_CONTROL', []));
  });
});
