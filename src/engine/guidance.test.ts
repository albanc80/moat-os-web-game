import { describe, expect, it } from 'vitest';
import { LOBBIED_MARKER } from '../data/eventDeck';
import type { GameState } from '../types/game';
import { MOAT_DECAY_PER_QUARTER, VERTICALS } from './config';
import { newGame, placeNode, resolveEvent, startQuarter } from './game';
import { goalsFor, hintsFor } from './guidance';
import { simulateQuarter } from './simulate';
import { must, riskyStarter } from './testUtils';

describe('guidance', () => {
  it('flags a wrapper incident first and lists the vertical goals', () => {
    const s = riskyStarter(newGame('B2B_SAAS', 7));
    const hints = hintsFor(s);
    expect(hints[0].tone).toBe('danger');
    expect(hints[0].text).toContain('will cause an incident');
    const goals = goalsFor(s).map((g) => g.label);
    expect(goals[0]).toContain('Survive');
    expect(goals).toContain('ARR at least $3M');
    expect(goals.at(-1)).toContain('A grade');
  });

  it('points at the inbox while an event is pending, and only at the inbox', () => {
    const s: GameState = { ...newGame('B2B_SAAS', 7), phase: 'EVENT' };
    expect(hintsFor(s)).toEqual([{ tone: 'warn', text: expect.stringContaining('Executive Inbox') }]);
  });

  it('explains a starved station', () => {
    const s = must(placeNode({ ...newGame('INDUSTRIAL', 7), quarter: 3 }, 'biz_core_ai_feature', { x: 0, y: 0 }));
    expect(hintsFor(s, 10).some((h) => h.text.includes('bottlenecked') && h.text.includes('AI / Control input'))).toBe(true);
  });

  it('marks vertical targets done from live values', () => {
    const s: GameState = { ...newGame('INDUSTRIAL', 7), moatScore: 61, dataReadiness: 50 };
    const byLabel = Object.fromEntries(goalsFor(s).map((g) => [g.label, g.done]));
    expect(byLabel['Moat at least 60']).toBe(false); // met, but targets are judged at exit
    expect(goalsFor(s).find((g) => g.label === 'Moat at least 60')?.onTrack).toBe(true);
    expect(goalsFor({ ...s, gameOverReason: 'IPO_EXIT' }).find((g) => g.label === 'Moat at least 60')?.done).toBe(true);
    expect(byLabel['Data Readiness at least 70']).toBe(false);
  });
});

describe('vertical rules and late-game pressure', () => {
  it('FinTech incidents cost 1.5x the trust of the same incident in B2B', () => {
    const b2b = riskyStarter(newGame('B2B_SAAS', 7)); // wrapper above the risk threshold
    const lossB2b = b2b.trustScore - simulateQuarter(b2b).trustScore;
    const fin: GameState = { ...b2b, vertical: 'FINTECH_HEALTH' };
    const lossFin = fin.trustScore - simulateQuarter(fin).trustScore;
    expect(lossB2b).toBeGreaterThan(0);
    expect(lossFin).toBeCloseTo(Math.round(lossB2b * 1.5), 0);
  });

  it('GovTech doubles the trust cost of an incident; Consumer AI grows faster than B2B from the same board', () => {
    const b2b = riskyStarter(newGame('B2B_SAAS', 7));
    const lossB2b = b2b.trustScore - simulateQuarter(b2b).trustScore;
    const gov: GameState = { ...b2b, vertical: 'GOVTECH' };
    expect(gov.trustScore - simulateQuarter(gov).trustScore).toBeCloseTo(Math.round(lossB2b * 2), 0);
    const consumer: GameState = { ...b2b, vertical: 'CONSUMER_AI' };
    expect(simulateQuarter(consumer).arr).toBeGreaterThan(simulateQuarter(b2b).arr);
  });

  it('every vertical starts from its preset and lists its own goals and tip', () => {
    for (const v of Object.values(VERTICALS)) {
      const s = newGame(v.id, 7);
      expect([s.cash, s.arr, s.trustScore, s.moatScore]).toEqual([v.cash, v.arr, v.trustScore, v.moatScore]);
      expect(goalsFor(s).map((g) => g.label)).toEqual(expect.arrayContaining(v.targets.map((t) => t.label)));
    }
    const gov = newGame('GOVTECH', 7);
    expect(hintsFor(gov, 10).some((h) => h.text.startsWith('GovTech:'))).toBe(true);
  });

  it('moat erodes from the commoditization quarter on', () => {
    const empty: GameState = { ...newGame('B2B_SAAS', 7), nodes: [], edges: [], moatScore: 30 };
    expect(simulateQuarter({ ...empty, quarter: 4 }).moatScore).toBe(30);
    expect(simulateQuarter({ ...empty, quarter: 5 }).moatScore).toBe(30 - MOAT_DECAY_PER_QUARTER);
  });

  it('lobbying in Q8 brings the regulatory fine in Q9; complying does not', () => {
    const atQ8 = startQuarter({ ...newGame('B2B_SAAS', 7), quarter: 8 });
    const q8Index = atQ8.activeEvents.findIndex((e) => e.id === 'event_q8_eu_ai_act');
    const ordered: GameState = { ...atQ8, activeEvents: [atQ8.activeEvents[q8Index], ...atQ8.activeEvents.filter((_, i) => i !== q8Index)] };
    const fineDue = (option: 0 | 1) => {
      const after = must(resolveEvent(ordered, option));
      return startQuarter({ ...after, activeEvents: [], phase: 'ARCHITECT', quarter: 9 }).activeEvents.some((e) => e.id === 'event_q9_regulatory_fine');
    };
    expect(must(resolveEvent(ordered, 1)).resolvedEvents).toContain(LOBBIED_MARKER);
    expect(fineDue(1)).toBe(true);
    expect(fineDue(0)).toBe(false);
  });
});
