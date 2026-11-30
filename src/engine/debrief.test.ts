import { describe, expect, it } from 'vitest';
import { NODE_CATALOG } from '../data/nodeCatalog';
import type { GameState, VerticalId } from '../types/game';
import { VERTICALS } from './config';
import { debriefFor } from './debrief';
import { newGame } from './game';
import { careful, greedy, passive, playthrough, reckless, type Bot } from './testUtils';

const BOTS: Record<string, Bot> = { passive, reckless, greedy, careful };
const verticals = Object.keys(VERTICALS) as VerticalId[];

/** Catalog stations the player never placed: naming one in a lesson would hand over the solution. */
const unbuiltNames = (s: GameState) => {
  const placed = new Set(s.nodes.map((n) => n.nodeDefId));
  return NODE_CATALOG.filter((d) => !placed.has(d.id)).map((d) => d.name);
};

describe('end-of-run debrief', () => {
  for (const vertical of verticals) {
    it(`${vertical}: every strategy gets strengths and lessons that hint without naming unbuilt stations`, () => {
      for (const [name, bot] of Object.entries(BOTS)) {
        const s = playthrough(vertical, bot);
        const d = debriefFor(s);
        expect(d.strengths.length, `${name} strengths`).toBeGreaterThan(0);
        expect(d.strengths.length).toBeLessThanOrEqual(4);
        expect(d.lessons.length).toBeLessThanOrEqual(4);
        for (const text of d.lessons) {
          for (const station of unbuiltNames(s)) expect(text, `${name}: "${text}"`).not.toContain(station);
        }
      }
    });
  }

  it('leads a bankruptcy with why the cash ran out', () => {
    for (const vertical of verticals) {
      const s = playthrough(vertical, reckless);
      expect(s.gameOverReason).toBe('BANKRUPTCY');
      expect(debriefFor(s).lessons[0]).toMatch(/^(You spent \$\S+ on new stations|.+ were your biggest bill|An Inbox decision)/);
    }
  });

  it('names the specific causes of a bankruptcy, strongest first', () => {
    const l = debriefFor(playthrough('B2B_SAAS', reckless)).lessons;
    expect(l[0]).toMatch(/^You spent \$290k on new stations in Q5/);
    expect(l[1]).toMatch(/^Station running costs were your biggest bill in Q5/);
    expect(l[2]).toMatch(/^31 incidents/);
    expect(l[3]).toMatch(/^Cash fell 4 quarters in a row/);
  });

  it('blames the Inbox when an event choice caused the bankruptcy, without counting the unplayed quarter', () => {
    const base = newGame('B2B_SAAS', 7);
    // Shape of game.ts resolveEvent bankruptcy in Q1: an extra snapshot, no report for the quarter.
    const s: GameState = { ...base, cash: -5_000, phase: 'GAME_OVER', gameOverReason: 'BANKRUPTCY', history: [...base.history, { ...base.history[0], quarter: 1, cash: -5_000 }] };
    const d = debriefFor(s);
    expect(d.lessons[0]).toMatch(/Inbox decision in Q1/);
    expect(d.strengths).toEqual(['Short runs are cheap lessons: you now know how fast cash can go.']);
  });

  it('diagnoses board problems: empty layers, starved stations, commoditized stations', () => {
    expect(debriefFor(playthrough('B2B_SAAS', passive)).lessons.join(' ')).toMatch(/no Business \/ Product station/);
    expect(debriefFor(playthrough('GOVTECH', reckless)).lessons.join(' ')).toMatch(/ran starved of input/);
    expect(debriefFor(playthrough('B2B_SAAS', careful)).lessons.join(' ')).toMatch(/Frontier LLM API Wrapper lost its edge .* in Q5/);
  });

  it('leads with lessons the last run did not show, keeping the bankruptcy cause first and marking repeats', () => {
    const s = playthrough('B2B_SAAS', reckless);
    const first = debriefFor(s);
    const second = debriefFor(s, first.lessonKeys);
    expect(second.lessonKeys.slice(0, 2)).toEqual(['cash-build', 'cash-bill']); // why the run ended always leads
    expect(second.lessons[0]).toBe(`Again this run: ${first.lessons[0]}`);
    for (const key of second.lessonKeys.slice(2)) expect(first.lessonKeys).not.toContain(key);
  });

  it('says "again" on every lesson when a run repeats the last run with nothing new to show', () => {
    const s = playthrough('B2B_SAAS', careful);
    const first = debriefFor(s);
    expect(debriefFor(s, first.lessonKeys).lessons).toEqual(first.lessons.map((t) => `Again this run: ${t}`));
  });

  it('quotes the run\'s own quarters and numbers in its lessons', () => {
    const p = playthrough('B2B_SAAS', passive);
    const seenAll = debriefFor(p, debriefFor(p).lessonKeys);
    expect(seenAll.lessons.join(' ')).toMatch(/Trust took its biggest hit in Q\d+: down \d+ points/);
    expect(debriefFor(playthrough('B2B_SAAS', careful)).lessons.join(' ')).toMatch(/were \d+% of your Q12 spend \(\$\S+ of \$\S+\)/);
    expect(debriefFor(playthrough('B2B_SAAS', careful)).lessons.join(' ')).toMatch(/caught up in Q5 and ran that way for 7 more quarters/);

    // One station placed in the final quarter: the debrief notices the late start.
    const late: GameState = { ...p, nodes: [...p.nodes, { ...p.nodes[0], instanceId: 'n_late', nodeDefId: 'data_raw_crm' }] };
    const others = debriefFor(late).lessonKeys.filter((k) => k !== 'late-start');
    const d = debriefFor(late, others);
    expect(d.lessonKeys[0]).toBe('late-start');
    expect(d.lessons[0]).toMatch(/^Your first new station went up in Q12 of 12/);
  });

  it('flags a passive run for building nothing, and credits a careful run with its targets', () => {
    const p = debriefFor(playthrough('B2B_SAAS', passive));
    expect(p.lessons.join(' ')).toMatch(/beyond the starter board/);
    expect(p.strengths[0]).toMatch(/survived all 12 quarters/);

    for (const vertical of verticals) {
      const d = debriefFor(playthrough(vertical, careful));
      for (const t of VERTICALS[vertical].targets) expect(d.strengths.join(' ')).toContain(t.label);
      expect(d.lessons.join(' ')).not.toMatch(/Missed/);
    }
  });
});
