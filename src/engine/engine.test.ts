import { describe, expect, it } from 'vitest';
import type { CanvasEdge, CanvasNode, GameState, VerticalId } from '../types/game';
import { makeEdge } from './board';
import { EVENT_COGS_FLOOR, INCIDENT_RISK_THRESHOLD, VERTICALS } from './config';
import {
  advanceQuarter,
  canRemove,
  connect,
  newGame,
  optionBlocker,
  placeNode,
  removeNode,
  resolveEvent,
  rewindToQuarter,
  runQuarter,
  startQuarter,
} from './game';
import { analyzeGraph, canConnect } from './graph';
import { computeScorecard, gradeFor } from './scorecard';
import { simulateQuarter } from './simulate';
import { must, playthrough, riskyStarter } from './testUtils';

const node = (instanceId: string, nodeDefId: string, hitlLevel = 50): CanvasNode => ({
  instanceId, nodeDefId, hitlLevel, position: { x: 0, y: 0 }, healthState: 'OPTIMAL',
});
const board = (s: GameState, nodes: CanvasNode[], edges: [string, string][]): GameState => ({
  ...s, nodes, edges: edges.map(([a, b]): CanvasEdge => makeEdge(a, b)),
});
const b2b = () => newGame('B2B_SAAS', 7);

describe('Verification Gate 1: simulateQuarter', () => {
  it('cash decreases when quarterly spend exceeds quarterly revenue', () => {
    const s = { ...b2b(), arr: 100_000 };
    const next = simulateQuarter(s);
    const r = next.lastReport!;
    expect(r.totalSpend).toBeGreaterThan(r.revenue);
    expect(next.cash).toBeLessThan(s.cash);
    expect(Math.abs(next.cash - (s.cash + r.revenue - r.totalSpend))).toBeLessThanOrEqual(1);
  });

  it('gross margin turns negative when token costs scale without semantic caching, and the cache fixes it', () => {
    const s = b2b();
    const heavy = board(s,
      [node('crm', 'data_raw_crm', 0), node('w1', 'ai_frontier_wrapper', 100), node('w2', 'ai_frontier_wrapper', 100), node('w3', 'ai_frontier_wrapper', 100)],
      [['crm', 'w1'], ['crm', 'w2'], ['crm', 'w3']]);
    expect(simulateQuarter(heavy).grossMargin).toBeLessThan(0);

    const cached = board(s, [...heavy.nodes, node('etl', 'data_etl_pipeline'), node('cache', 'ai_semantic_cache')],
      [['crm', 'w1'], ['crm', 'w2'], ['crm', 'w3'], ['crm', 'etl'], ['etl', 'cache']]);
    expect(simulateQuarter(cached).grossMargin).toBeGreaterThan(0);
  });

  it('risk above 0.55 logs an incident and penalizes trust; high HITL prevents it', () => {
    const s = riskyStarter(b2b()); // Q = 35 + 5 = 40, HITL 50 => R = 0.56
    expect(analyzeGraph(s).n_starter_ai.risk).toBeCloseTo(0.56, 5);
    const next = simulateQuarter(s);
    expect(next.lastReport!.incidents).toEqual(['Incident on Frontier LLM API Wrapper: Hallucinated output reached client.']);
    const drop = s.trustScore - next.trustScore;
    expect(drop).toBeGreaterThanOrEqual(8);
    expect(drop).toBeLessThanOrEqual(15);
    expect(next.history.at(-1)!.incidents).toHaveLength(1);

    const safe = { ...s, nodes: s.nodes.map((n) => (n.instanceId === 'n_starter_ai' ? { ...n, hitlLevel: 100 } : n)) };
    expect(simulateQuarter(safe).lastReport!.incidents).toHaveLength(0);
  });

  it('incidents halve the node ARR contribution', () => {
    const s = riskyStarter(b2b());
    const safe = { ...s, nodes: s.nodes.map((n) => ({ ...n, hitlLevel: 100 })) };
    expect(simulateQuarter(s).lastReport!.growthRate).toBeLessThan(simulateQuarter(safe).lastReport!.growthRate);
  });

  it('is deterministic and does not mutate its input', () => {
    const s = b2b();
    const before = JSON.stringify(s);
    expect(JSON.stringify(simulateQuarter(s))).toBe(JSON.stringify(simulateQuarter(s)));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('Verification Gate 2: catalog, graph rules and events', () => {
  it('Q5 wrapper shock commoditizes thin wrappers unless a fine-tuned SLM or flywheel is connected', () => {
    const s = { ...b2b(), quarter: 5, dataReadiness: 60 }; // clean data, so HALLUCINATING does not take precedence
    expect(analyzeGraph(s).n_starter_ai.health).toBe('COMMODITIZED');
    expect(analyzeGraph({ ...s, quarter: 4 }).n_starter_ai.health).not.toBe('COMMODITIZED');

    const q4 = simulateQuarter({ ...s, quarter: 4, nodes: s.nodes.map((n) => ({ ...n, hitlLevel: 100 })) });
    const q5 = simulateQuarter({ ...s, nodes: s.nodes.map((n) => ({ ...n, hitlLevel: 100 })) });
    expect(q5.lastReport!.growthRate).toBeLessThan(q4.lastReport!.growthRate);

    const anchored = board(s, [...s.nodes, node('slm', 'ai_fine_tuned_slm')], [['n_starter_data', 'n_starter_ai'], ['n_starter_data', 'slm'], ['n_starter_ai', 'slm']]);
    expect(analyzeGraph(anchored).n_starter_ai.health).not.toBe('COMMODITIZED');
  });

  it('rejects invalid layer connections, full ports, duplicates and loops', () => {
    const s = board(b2b(),
      [node('crm', 'data_raw_crm'), node('etl', 'data_etl_pipeline'), node('w', 'ai_frontier_wrapper'), node('g', 'ai_guardrails'), node('cop', 'biz_team_copilots')],
      [['crm', 'w'], ['w', 'g'], ['g', 'cop']]);
    const check = (a: string, b: string) => canConnect(s.nodes, s.edges, a, b).ok;
    expect(check('cop', 'w')).toBe(false); // BIZ feeds nothing
    expect(check('w', 'etl')).toBe(false); // AI cannot feed DATA
    expect(check('etl', 'crm')).toBe(false); // CRM has 0 inputs
    expect(check('crm', 'w')).toBe(false); // duplicate
    expect(check('g', 'w')).toBe(false); // loop w -> g -> w
    expect(check('w', 'cop')).toBe(false); // copilots max 1 input
    expect(check('crm', 'etl')).toBe(true); // DATA -> DATA allowed (vector store etc. need it)
    expect(check('etl', 'w')).toBe(true);
  });

  it('nodes missing their required input are BOTTLENECKED and produce 20%', () => {
    const s = board(b2b(), [node('crm', 'data_raw_crm'), node('cop', 'biz_team_copilots')], [['crm', 'cop']]);
    expect(analyzeGraph(s).cop.health).toBe('BOTTLENECKED'); // DATA -> BIZ bypasses AI
    const wired = board(b2b(), [node('crm', 'data_raw_crm'), node('w', 'ai_frontier_wrapper', 100), node('cop', 'biz_team_copilots')], [['crm', 'w'], ['w', 'cop']]);
    expect(analyzeGraph(wired).cop.health).toBe('OPTIMAL');
  });

  it('dismantling refunds 50% capital, costs 1 SP, removes edges and protects starters in Q1', () => {
    const s = b2b();
    expect(canRemove(s, 'n_starter_ai').ok).toBe(false);
    const q2 = { ...s, quarter: 2 };
    const after = must(removeNode(q2, 'n_starter_ai'));
    expect(after.cash).toBe(q2.cash + 10_000);
    expect(after.sprintPoints).toBe(q2.sprintPoints - 1);
    expect(after.edges).toHaveLength(0);
  });

  it('placing a node charges capital and sprint points and respects unlock quarters and budgets', () => {
    const s = b2b();
    expect(placeNode(s, 'ai_guardrails', { x: 0, y: 0 }).ok).toBe(false); // unlocks Q2
    const after = must(placeNode(s, 'data_etl_pipeline', { x: 0, y: 0 }));
    expect(after.cash).toBe(s.cash - 80_000);
    expect(after.sprintPoints).toBe(s.sprintPoints - 3);
    expect(placeNode({ ...after, sprintPoints: 2 }, 'data_etl_pipeline', { x: 0, y: 0 }).ok).toBe(false);
    expect(placeNode({ ...after, cash: 10_000 }, 'data_etl_pipeline', { x: 0, y: 0 }).ok).toBe(false);
  });

  it('fires quarter and condition triggers; the CISO audit is FinTech-only', () => {
    const fin = startQuarter({ ...newGame('FINTECH_HEALTH', 1), quarter: 3 });
    expect(fin.activeEvents.map((e) => e.id)).toContain('event_q3_ciso_gate');
    const saas = startQuarter({ ...b2b(), quarter: 3 });
    expect(saas.activeEvents.map((e) => e.id)).not.toContain('event_q3_ciso_gate');
    expect(startQuarter({ ...b2b(), quarter: 2 }).activeEvents[0].id).toBe('event_q2_shadow_ai');
  });

  it('Shadow AI clamp-down deploys a working Copilots node that adds +2 max SP next quarter', () => {
    const q2 = startQuarter({ ...b2b(), quarter: 2 });
    const s = must(resolveEvent(q2, 0));
    const cop = s.nodes.find((n) => n.nodeDefId === 'biz_team_copilots')!;
    expect(cop.healthState).toBe('OPTIMAL');
    const q3 = must(advanceQuarter(simulateQuarter(s)));
    expect(q3.maxSprintPoints).toBe(q2.maxSprintPoints + 2);
  });

  it('gross-margin events become COGS modifiers with the right duration', () => {
    const q4 = startQuarter({ ...b2b(), quarter: 4, resolvedEvents: [] });
    expect(q4.activeEvents[0].id).toBe('event_q4_token_cost_spike');
    const absorbed = must(resolveEvent(q4, 0));
    expect(absorbed.marginModifiers).toEqual([{ source: 'event_q4_token_cost_spike', delta: -15, quartersLeft: 1 }]);
    const baseline = simulateQuarter({ ...absorbed, marginModifiers: [] });
    const hit = simulateQuarter(absorbed);
    expect(hit.grossMargin).toBeCloseTo(baseline.grossMargin - 15, 0);
    expect(hit.cash).toBeLessThan(baseline.cash);
    expect(hit.marginModifiers).toEqual([]);
  });

  it('blocks event options the player cannot afford in Sprint Points', () => {
    const q7 = startQuarter({ ...b2b(), quarter: 7, dataReadiness: 30 });
    const poor = { ...q7, sprintPoints: 2 };
    expect(poor.activeEvents[0].id).toBe('event_q7_data_poisoning');
    expect(optionBlocker(poor, 0)).toMatch(/Sprint Points/);
    expect(resolveEvent(poor, 0).ok).toBe(false);
    expect(resolveEvent(poor, 1).ok).toBe(true);
  });
});

describe('Verification Gate 4: end of run and Rewind & Pivot', () => {
  it('triggers bankruptcy at $0 cash after a quarter', () => {
    const s = simulateQuarter({ ...b2b(), cash: 1_000, arr: 50_000 });
    expect(s.phase).toBe('GAME_OVER');
    expect(s.gameOverReason).toBe('BANKRUPTCY');
    expect(computeScorecard(s).grade).toBe('F');
  });

  it('triggers bankruptcy when an event drains the last cash', () => {
    const q9 = startQuarter({ ...b2b(), quarter: 9, cash: 150_000 });
    const s = must(resolveEvent(q9, 0)); // acquire for $200k
    expect(s.gameOverReason).toBe('BANKRUPTCY');
  });

  it('reaches a Q12 IPO exit with a full history', () => {
    const s = playthrough('B2B_SAAS', { plan: (x) => x, choose: () => 1 });
    expect(s.gameOverReason).toBe('IPO_EXIT');
    expect(s.history.map((h) => h.quarter)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('rewinds from Q8 to Q4, allows a different setup, and resumes cleanly', () => {
    let s = newGame('FINTECH_HEALTH', 3);
    while (s.quarter < 8 || s.phase !== 'ARCHITECT') {
      if (s.phase === 'EVENT') s = must(resolveEvent(s, 1));
      else if (s.phase === 'ARCHITECT') s = must(runQuarter(s));
      else s = must(advanceQuarter(s));
    }
    const q4Entry = s.timeline.find((t) => t.quarter === 4)!;
    const r = must(rewindToQuarter(s, 4));
    expect(r.quarter).toBe(4);
    expect(r.cash).toBe(q4Entry.cash);
    expect(r.history.map((h) => h.quarter)).toEqual([0, 1, 2, 3]);
    expect(r.timeline.map((t) => t.quarter)).toEqual([1, 2, 3, 4]);
    expect(r.resolvedEvents).not.toContain('event_q8_eu_ai_act');
    expect(r.activeEvents.map((e) => e.id)).toEqual(['event_q4_token_cost_spike']); // the decision replays

    // Pivot: pick the other option and build differently, then finish the run.
    let p = must(resolveEvent(r, 0));
    p = must(placeNode(p, 'data_etl_pipeline', { x: 0, y: 0 }));
    p = must(connect(p, 'n_starter_data', p.nodes.at(-1)!.instanceId));
    while (p.phase !== 'GAME_OVER') {
      if (p.phase === 'EVENT') p = must(resolveEvent(p, 1));
      else if (p.phase === 'ARCHITECT') p = must(runQuarter(p));
      else p = must(advanceQuarter(p));
    }
    expect(p.history.map((h) => h.quarter)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(new Set(p.resolvedEvents).size).toBe(p.resolvedEvents.length);
  });

  it('rewinding restores the exact quarter-start snapshot', () => {
    const full = playthrough('B2B_SAAS', { plan: (x) => x, choose: () => 0 }, 11);
    const rewound = must(rewindToQuarter(full, 1));
    expect(JSON.stringify(rewound.timeline[0])).toBe(JSON.stringify(full.timeline[0]));
    expect(rewound.cash).toBe(full.timeline[0].cash);
  });
});

describe('Section 7: VC scorecard', () => {
  it('computes the four category scores and composite', () => {
    const s: GameState = {
      ...b2b(),
      grossMargin: 80, cash: 600_000, moatScore: 50, dataReadiness: 50, trustScore: 70,
      history: [{ quarter: 1, cash: 0, arr: 0, grossMargin: 0, valuation: 0, dataReadiness: 0, trustScore: 0, moatScore: 0, incidents: ['x'] }],
      gameOverReason: 'IPO_EXIT',
    };
    const c = computeScorecard(s); // starter board: 1 DATA, 1 AI, 0 BIZ
    expect(c.capital).toBe(68); // 80*0.6 + 600k/30k
    expect(c.moat).toBe(50); // 50*0.7 + 50*0.3
    expect(c.governance).toBe(58); // 70 - 1*12
    expect(c.org).toBe(20); // a layer is empty
    expect(c.composite).toBe(51); // 20.4 + 15 + 11.6 + 4
    expect(c.grade).toBe('D');
  });

  it('maps grade boundaries and forces F on bankruptcy', () => {
    expect(gradeFor(90, false).grade).toBe('A+');
    expect(gradeFor(89.9, false).grade).toBe('A');
    expect(gradeFor(70, false).grade).toBe('B');
    expect(gradeFor(55, false).grade).toBe('C');
    expect(gradeFor(40, false).grade).toBe('D');
    expect(gradeFor(39.9, false).grade).toBe('F');
    expect(gradeFor(95, true).grade).toBe('F');
  });
});

describe('starter board (SRD v1.1 4.1)', () => {
  it('no vertical trips an incident on an untouched Q1 board', () => {
    for (const id of Object.keys(VERTICALS) as VerticalId[]) {
      const s = newGame(id, 7);
      const risk = analyzeGraph(s).n_starter_ai.risk!;
      expect(risk, id).toBeLessThanOrEqual(INCIDENT_RISK_THRESHOLD);
      expect(simulateQuarter(s).lastReport!.incidents, id).toEqual([]);
    }
  });
});

describe('event margin modifiers (SRD v1.1 3.3.6)', () => {
  it('bonuses cut inference COGS to at most the floor share; penalties still add cost', () => {
    const s = b2b();
    const raw = simulateQuarter(s).lastReport!.cogsInference;
    expect(raw).toBeGreaterThan(0);
    const boosted = simulateQuarter({ ...s, marginModifiers: [{ source: 'test', delta: 90, quartersLeft: null }] });
    expect(Math.abs(boosted.lastReport!.cogsInference - raw * EVENT_COGS_FLOOR)).toBeLessThanOrEqual(1); // both sides rounded
    expect(boosted.grossMargin).toBeLessThan(100);
    const penalty = simulateQuarter({ ...s, marginModifiers: [{ source: 'test', delta: -15, quartersLeft: 1 }] });
    expect(penalty.lastReport!.cogsInference).toBeGreaterThan(raw);
    // Modifiers are summed before the floor: +40 and -15 act as one +25 shift, not floored per modifier.
    const mixed = simulateQuarter({ ...s, marginModifiers: [{ source: 'a', delta: 40, quartersLeft: null }, { source: 'b', delta: -15, quartersLeft: 1 }] });
    const net = simulateQuarter({ ...s, marginModifiers: [{ source: 'c', delta: 25, quartersLeft: null }] });
    expect(mixed.lastReport!.cogsInference).toBe(net.lastReport!.cogsInference);
  });
});
