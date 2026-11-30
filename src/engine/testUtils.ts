// Shared helpers for engine tests: scripted "bot" playthroughs.
import { getNodeDef } from '../data/nodeCatalog';
import type { GameState, VerticalId } from '../types/game';
import { advanceQuarter, connect, newGame, placeNode, resolveEvent, runQuarter, setHitl, type Outcome } from './game';
import { simulateQuarter } from './simulate';

export function must(outcome: Outcome): GameState {
  if (!outcome.ok) throw new Error(outcome.reason);
  return outcome.state;
}

/** Try an action; keep the old state if the rules reject it. */
export function attempt(state: GameState, outcome: Outcome): GameState {
  return outcome.ok ? outcome.state : state;
}

export function build(state: GameState, defId: string, inputs: string[], hitl?: number): GameState {
  const placed = placeNode(state, defId, { x: 100 + state.nodes.length * 60, y: 100 + state.nodes.length * 30 });
  if (!placed.ok) return state;
  let s = placed.state;
  const id = s.nodes[s.nodes.length - 1].instanceId;
  for (const src of inputs) s = attempt(s, connect(s, src, id));
  if (hitl !== undefined) s = attempt(s, setHitl(s, id, hitl));
  return s;
}

/** The starter board with its wrapper at HITL 50 (risk 0.56 in B2B): the pre-v1.1 default, which trips a Q1 incident. */
export function riskyStarter(state: GameState): GameState {
  return { ...state, nodes: state.nodes.map((n) => (n.instanceId === 'n_starter_ai' ? { ...n, hitlLevel: 50 } : n)) };
}

export const idOf = (state: GameState, defId: string) => state.nodes.find((n) => n.nodeDefId === defId)?.instanceId ?? '';

export interface Bot {
  plan: (state: GameState) => GameState;
  choose: (state: GameState) => 0 | 1;
}

export function playthrough(vertical: VerticalId, bot: Bot, seed = 42): GameState {
  let s = newGame(vertical, seed);
  for (let guard = 0; guard < 200 && s.phase !== 'GAME_OVER'; guard++) {
    if (s.phase === 'EVENT') {
      const pick = bot.choose(s);
      const r = resolveEvent(s, pick);
      s = r.ok ? r.state : must(resolveEvent(s, pick === 0 ? 1 : 0));
    } else if (s.phase === 'ARCHITECT') {
      s = must(runQuarter(bot.plan(s)));
    } else if (s.phase === 'SUMMARY') {
      s = must(advanceQuarter(s));
    }
  }
  return s;
}

// ---- Scripted strategies (shared by the balance and debrief tests) ----

/** Does nothing, takes the second (usually cheap) option every time. */
export const passive: Bot = { plan: (s) => s, choose: () => 1 };

/** Ships revenue products fast, no data or governance investment, HITL at zero. */
export const reckless: Bot = {
  choose: () => 0,
  plan: (s) => {
    const ai = idOf(s, 'ai_frontier_wrapper');
    let n = attempt(s, setHitl(s, ai, 0));
    for (const def of ['biz_outbound_sdr', 'biz_support_agent', 'biz_core_ai_feature', 'ai_agent_orchestrator', 'biz_flywheel_product']) {
      n = build(n, def, [ai, idOf(n, 'ai_agent_orchestrator')].filter(Boolean), 0);
    }
    return n;
  },
};

/** Data first, guardrails, cache, then moat products, keeping a cash reserve. */
export function disciplined(reserve: number): Bot {
  return {
    choose: (s) =>
      ['event_q9_distressed_competitor', 'event_q11_key_talent_poached', 'event_q4_token_cost_spike'].includes(s.activeEvents[0].id) ? 1 : 0,
    plan: (s: GameState) => {
      let n = s;
      // Like a player reading the HUD projection: build only if projected end-of-quarter cash stays above the reserve.
      const want = (d: string, inputs: () => string[], hitl?: number) => {
        if (n.nodes.some((x) => x.nodeDefId === d) || n.cash < getNodeDef(d).capitalCost) return;
        const candidate = build(n, d, inputs(), hitl);
        if (simulateQuarter(candidate).cash > reserve) n = candidate;
      };
      want('data_etl_pipeline', () => [idOf(n, 'data_raw_crm')]);
      n = attempt(n, connect(n, idOf(n, 'data_etl_pipeline'), idOf(n, 'ai_frontier_wrapper')));
      n = attempt(n, setHitl(n, idOf(n, 'ai_frontier_wrapper'), 60));
      want('ai_guardrails', () => [idOf(n, 'ai_frontier_wrapper')], 60);
      want('ai_semantic_cache', () => [idOf(n, 'data_etl_pipeline')]);
      want('biz_core_ai_feature', () => [idOf(n, 'ai_guardrails')], 60);
      want('data_vector_store', () => [idOf(n, 'data_etl_pipeline')]);
      want('ai_fine_tuned_slm', () => [idOf(n, 'data_vector_store')], 50);
      want('data_feedback_lake', () => [idOf(n, 'data_etl_pipeline')]);
      want('biz_flywheel_product', () => [idOf(n, 'ai_fine_tuned_slm'), idOf(n, 'ai_guardrails')], 50);
      return n;
    },
  };
}

/** Disciplined play with no cash reserve: overbuilds into bankruptcy. */
export const greedy = disciplined(0);
/** Disciplined play keeping a $500k reserve: the intended winning strategy. */
export const careful = disciplined(500_000);
