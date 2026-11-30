import { EVENT_DECK } from '../data/eventDeck';
import { getNodeDef } from '../data/nodeCatalog';
import type { GameState, TimelineEntry, VerticalId } from '../types/game';
import { makeEdge, makeNode } from './board';
import { DELETE_REFUND_RATE, DELETE_SPRINT_COST, STARTER_HITL, VERTICALS } from './config';
import { analyzeGraph, canConnect, withHealth, type Check } from './graph';
import { simulateQuarter, snapshotOf } from './simulate';

// Pure state transitions. The Zustand store is a thin wrapper around these.

export type Outcome = { ok: true; state: GameState } | { ok: false; reason: string };

const fail = (reason: string): Outcome => ({ ok: false, reason });
const done = (state: GameState): Outcome => ({ ok: true, state });

export const STARTER_IDS = new Set(['n_starter_data', 'n_starter_ai']);

export function newGame(vertical: VerticalId, seed: number): GameState {
  const v = VERTICALS[vertical];
  const base: GameState = {
    quarter: 1,
    phase: 'ARCHITECT',
    vertical,
    cash: v.cash,
    arr: v.arr,
    grossMargin: 0,
    sprintPoints: v.sprintPoints,
    maxSprintPoints: v.sprintPoints,
    dataReadiness: v.dataReadiness,
    trustScore: v.trustScore,
    moatScore: v.moatScore,
    // SRD 4.1 starter board
    nodes: [
      { instanceId: 'n_starter_data', nodeDefId: 'data_raw_crm', position: { x: 100, y: 200 }, hitlLevel: 50, healthState: 'OPTIMAL' },
      { instanceId: 'n_starter_ai', nodeDefId: 'ai_frontier_wrapper', position: { x: 450, y: 200 }, hitlLevel: STARTER_HITL, healthState: 'OPTIMAL' },
    ],
    edges: [{ id: 'e_starter', sourceInstanceId: 'n_starter_data', targetInstanceId: 'n_starter_ai', animated: true }],
    history: [],
    activeEvents: [],
    resolvedEvents: [],
    gameOverReason: null,
    seed,
    marginModifiers: [],
    timeline: [],
    lastReport: null,
  };
  // Show the margin the starter board will actually produce, and a Q0 baseline for charts.
  base.grossMargin = simulateQuarter(base).grossMargin;
  base.history = [{ ...snapshotOf(base), quarter: 0 }];
  return startQuarter(base);
}

/** Resets sprint capacity, records the Rewind snapshot, then draws this quarter's events. */
export function startQuarter(state: GameState): GameState {
  const analysis = analyzeGraph(state);
  const bonusTypes = new Map<string, number>();
  for (const n of state.nodes) {
    const a = analysis[n.instanceId];
    if (a.def.baseImpact.sprintBonus > 0 && !a.bottlenecked) bonusTypes.set(a.def.id, a.def.baseImpact.sprintBonus);
  }
  const maxSprintPoints = VERTICALS[state.vertical].sprintPoints + [...bonusTypes.values()].reduce((s, b) => s + b, 0);

  let s: GameState = withHealth({ ...state, phase: 'ARCHITECT', maxSprintPoints, sprintPoints: maxSprintPoints, activeEvents: [] });
  const { timeline: _t, activeEvents: _a, lastReport: _r, ...entry } = s;
  s = { ...s, timeline: [...state.timeline, structuredClone(entry) as TimelineEntry] };

  const due = EVENT_DECK.filter(
    (e) => !s.resolvedEvents.includes(e.id) && (e.triggerQuarter === s.quarter || (e.triggerCondition?.(s) ?? false)),
  );
  return due.length ? { ...s, activeEvents: due, phase: 'EVENT' } : s;
}

export function canPlace(state: GameState, defId: string): Check {
  const def = getNodeDef(defId);
  if (state.phase !== 'ARCHITECT') return { ok: false, reason: 'You can only build during the Architect phase.' };
  if (def.unlockQuarter > state.quarter) return { ok: false, reason: `Unlocks in Q${def.unlockQuarter}.` };
  if (state.cash < def.capitalCost) return { ok: false, reason: 'Not enough cash.' };
  if (state.sprintPoints < def.sprintCost) return { ok: false, reason: 'Not enough Sprint Points.' };
  return { ok: true };
}

export function placeNode(state: GameState, defId: string, position: { x: number; y: number }): Outcome {
  const check = canPlace(state, defId);
  if (!check.ok) return fail(check.reason);
  const def = getNodeDef(defId);
  return done(
    withHealth({
      ...state,
      cash: state.cash - def.capitalCost,
      sprintPoints: state.sprintPoints - def.sprintCost,
      nodes: [...state.nodes, makeNode(state.nodes, defId, position)],
    }),
  );
}

export function canRemove(state: GameState, instanceId: string): Check {
  if (state.phase !== 'ARCHITECT') return { ok: false, reason: 'You can only dismantle during the Architect phase.' };
  if (state.quarter === 1 && STARTER_IDS.has(instanceId)) return { ok: false, reason: 'Starter nodes are locked during Q1.' };
  if (state.sprintPoints < DELETE_SPRINT_COST) return { ok: false, reason: 'Dismantling costs 1 Sprint Point.' };
  return { ok: true };
}

export function removeNode(state: GameState, instanceId: string): Outcome {
  const node = state.nodes.find((n) => n.instanceId === instanceId);
  if (!node) return fail('Unknown node.');
  const check = canRemove(state, instanceId);
  if (!check.ok) return fail(check.reason);
  const refund = Math.round(getNodeDef(node.nodeDefId).capitalCost * DELETE_REFUND_RATE);
  return done(
    withHealth({
      ...state,
      cash: state.cash + refund,
      sprintPoints: state.sprintPoints - DELETE_SPRINT_COST,
      nodes: state.nodes.filter((n) => n.instanceId !== instanceId),
      edges: state.edges.filter((e) => e.sourceInstanceId !== instanceId && e.targetInstanceId !== instanceId),
    }),
  );
}

export function connect(state: GameState, sourceId: string, targetId: string): Outcome {
  if (state.phase !== 'ARCHITECT') return fail('You can only rewire during the Architect phase.');
  const check = canConnect(state.nodes, state.edges, sourceId, targetId);
  if (!check.ok) return fail(check.reason);
  return done(withHealth({ ...state, edges: [...state.edges, makeEdge(sourceId, targetId)] }));
}

export function disconnect(state: GameState, edgeId: string): Outcome {
  if (state.phase !== 'ARCHITECT') return fail('You can only rewire during the Architect phase.');
  return done(withHealth({ ...state, edges: state.edges.filter((e) => e.id !== edgeId) }));
}

export function setHitl(state: GameState, instanceId: string, level: number): Outcome {
  if (state.phase !== 'ARCHITECT') return fail('HITL can only be changed during the Architect phase.');
  const node = state.nodes.find((n) => n.instanceId === instanceId);
  if (!node || !getNodeDef(node.nodeDefId).hitlConfigurable) return fail('This node has no HITL setting.');
  const hitlLevel = Math.round(Math.min(100, Math.max(0, level)));
  return done({ ...state, nodes: state.nodes.map((n) => (n.instanceId === instanceId ? { ...n, hitlLevel } : n)) });
}

export function moveNode(state: GameState, instanceId: string, position: { x: number; y: number }): GameState {
  return { ...state, nodes: state.nodes.map((n) => (n.instanceId === instanceId ? { ...n, position } : n)) };
}

/** Returns the reason an option is unavailable, or null. Options that would overdraw Sprint Points are blocked. */
export function optionBlocker(state: GameState, optionIndex: 0 | 1): string | null {
  const event = state.activeEvents[0];
  if (!event) return 'No active event.';
  const result = event.options[optionIndex].effect(state);
  if (result.sprintPoints !== undefined && result.sprintPoints < 0) return 'Not enough Sprint Points.';
  return null;
}

export function resolveEvent(state: GameState, optionIndex: 0 | 1): Outcome {
  if (state.phase !== 'EVENT' || !state.activeEvents.length) return fail('No event to resolve.');
  const blocker = optionBlocker(state, optionIndex);
  if (blocker) return fail(blocker);
  const event = state.activeEvents[0];
  const option = event.options[optionIndex];
  const patch = option.effect(state);

  let next: GameState = { ...state, ...patch };
  if (patch.grossMargin !== undefined && patch.grossMargin !== state.grossMargin) {
    next.marginModifiers = [
      ...state.marginModifiers,
      { source: event.id, delta: patch.grossMargin - state.grossMargin, quartersLeft: option.marginEffectQuarters ?? null },
    ];
  }
  const remaining = state.activeEvents.slice(1);
  next = withHealth({
    ...next,
    activeEvents: remaining,
    resolvedEvents: [...next.resolvedEvents, event.id], // keeps markers an option may add (see eventDeck)
    phase: remaining.length ? 'EVENT' : 'ARCHITECT',
  });
  if (next.cash <= 0) {
    next = { ...next, phase: 'GAME_OVER', gameOverReason: 'BANKRUPTCY', activeEvents: [], history: [...next.history, snapshotOf(next)] };
  }
  return done(next);
}

export function runQuarter(state: GameState): Outcome {
  if (state.phase !== 'ARCHITECT' && state.phase !== 'SIMULATING') return fail('Finish the inbox before simulating.');
  return done(simulateQuarter(state));
}

export function advanceQuarter(state: GameState): Outcome {
  if (state.phase !== 'SUMMARY') return fail('Nothing to advance.');
  return done(startQuarter({ ...state, quarter: state.quarter + 1 }));
}

/** Rewind & Pivot: restore the start of quarter `q` (before its events) and replay from there. */
export function rewindToQuarter(state: GameState, q: number): Outcome {
  const idx = state.timeline.findIndex((t) => t.quarter === q);
  if (idx < 0) return fail(`No snapshot for Q${q}.`);
  const entry = structuredClone(state.timeline[idx]);
  return done(
    startQuarter({ ...entry, timeline: state.timeline.slice(0, idx), activeEvents: [], lastReport: null, gameOverReason: null }),
  );
}
