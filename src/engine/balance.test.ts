import { describe, expect, it } from 'vitest';
import type { GameState, VerticalId } from '../types/game';
import { VERTICALS } from './config';
import { goalsFor } from './guidance';
import { computeScorecard } from './scorecard';
import { careful, greedy, passive, playthrough, reckless } from './testUtils';

// Guards the balance knobs in config.ts: the game must reward the SRD's intended
// strategy (data -> governance -> moat) and punish both inaction and recklessness.
const line = (s: GameState) => {
  const c = computeScorecard(s);
  return `Q${s.quarter} ${s.gameOverReason} cash=${s.cash} arr=${s.arr} gm=${s.grossMargin} D/T/M=${s.dataReadiness}/${s.trustScore}/${s.moatScore} grade=${c.grade} (${c.composite})`;
};

describe('balance', () => {
  const verticals = Object.keys(VERTICALS) as VerticalId[];
  for (const vertical of verticals) {
    it(`${vertical}: inaction scrapes by, recklessness and overbuilding go bankrupt, discipline earns a good IPO`, () => {
      const p = playthrough(vertical, passive);
      const r = playthrough(vertical, reckless);
      const g = playthrough(vertical, greedy);
      const d = playthrough(vertical, careful);
      console.log(`${vertical}\n passive  ${line(p)}\n reckless ${line(r)}\n greedy   ${line(g)}\n careful  ${line(d)}`);

      expect(p.gameOverReason).toBe('IPO_EXIT');
      expect(['D', 'F']).toContain(computeScorecard(p).grade);
      expect(r.gameOverReason).toBe('BANKRUPTCY');
      expect(g.gameOverReason).toBe('BANKRUPTCY');
      expect(d.gameOverReason).toBe('IPO_EXIT');
      expect(['A+', 'A', 'B']).toContain(computeScorecard(d).grade);
      // Every vertical is tuned so careful play meets both of its own targets.
      const done = new Set(goalsFor(d).filter((g) => g.done).map((g) => g.label));
      expect(VERTICALS[vertical].targets.map((t) => t.label).filter((l) => !done.has(l))).toEqual([]);
      // Tokens are never free: event margin bonuses must not pin margin at 100%.
      expect(d.grossMargin).toBeLessThan(95);
    });
  }
});
