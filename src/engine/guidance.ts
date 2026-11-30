// Player guidance derived from engine state: the run's goals and the most useful next moves.
// Pure functions, so hints always agree with what the simulation will actually do.
import { getNodeDef } from '../data/nodeCatalog';
import type { GameState } from '../types/game';
import {
  BOTTLENECK_FACTOR,
  CACHE_ROUTING_DISCOUNT,
  COMMODITIZATION_QUARTER,
  COMMODITIZED_FACTOR,
  INCIDENT_RISK_THRESHOLD,
  TOTAL_QUARTERS,
  VERTICALS,
  type VerticalPreset,
} from './config';
import { analyzeGraph, LAYER_LABEL, type NodeAnalysis } from './graph';
import { computeScorecard } from './scorecard';
import { simulateQuarter } from './simulate';

export interface Goal {
  label: string;
  /** Achieved: only possible once the run has ended in an IPO, since targets are judged at exit. */
  done: boolean;
  /** Currently met, but the run is still going, so it can still be lost. */
  onTrack: boolean;
  progress: string; // current value, e.g. "$1.2M" or "Q4 / 12"
}

export const A_GRADE_SCORE = 80;

const money = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}k`);
const incidentCount = (s: GameState) => s.history.reduce((n, h) => n + h.incidents.length, 0);

function metricValue(s: GameState, metric: VerticalPreset['targets'][number]['metric']): number {
  return metric === 'incidents' ? incidentCount(s) : s[metric];
}

function formatMetric(metric: VerticalPreset['targets'][number]['metric'], v: number): string {
  if (metric === 'arr') return money(v);
  if (metric === 'grossMargin') return `${v.toFixed(1)}%`;
  if (metric === 'incidents') return `${v}`;
  return `${Math.round(v)}`;
}

/** Universal goals (survive, grade A) plus the vertical's own win targets, evaluated on the current state. */
export function goalsFor(state: GameState): Goal[] {
  const v = VERTICALS[state.vertical];
  const composite = computeScorecard(state).composite;
  const exited = state.gameOverReason === 'IPO_EXIT';
  const judge = (met: boolean) => ({ done: met && exited, onTrack: met && !exited });
  return [
    {
      label: `Survive to the Q${TOTAL_QUARTERS} IPO without running out of cash`,
      ...judge(state.gameOverReason !== 'BANKRUPTCY'),
      progress: state.gameOverReason === 'BANKRUPTCY' ? 'Bankrupt' : `Q${Math.min(state.quarter, TOTAL_QUARTERS)} / ${TOTAL_QUARTERS}`,
    },
    ...v.targets.map((t) => {
      const value = metricValue(state, t.metric);
      return {
        label: t.label,
        ...judge((t.min === undefined || value >= t.min) && (t.max === undefined || value <= t.max)),
        progress: formatMetric(t.metric, value),
      };
    }),
    { label: `Exit with an A grade (score ${A_GRADE_SCORE}+)`, ...judge(composite >= A_GRADE_SCORE), progress: `${composite}` },
  ];
}

export type HintTone = 'danger' | 'warn' | 'tip' | 'ok';
export interface Hint {
  tone: HintTone;
  text: string;
}

const CACHE_ID = 'ai_semantic_cache';
const pct = (f: number) => `${Math.round(f * 100)}%`;
type Namer = (...ids: string[]) => string;
/** Catalog names (so hint text never drifts from the dock), flagged when not yet buildable. */
const namer = (state: GameState): Namer => (...ids) =>
  ids
    .map((id) => {
      const d = getNodeDef(id);
      return d.unlockQuarter > state.quarter ? `${d.name} (unlocks Q${d.unlockQuarter})` : d.name;
    })
    .join(', ');

/** Next moves ranked by urgency: blockers and losses first, then setup advice, then "simulate". */
export function hintsFor(state: GameState, limit = 4): Hint[] {
  if (state.phase === 'EVENT') return [{ tone: 'warn', text: 'Resolve the Executive Inbox decision on the right to unlock the floor.' }];
  if (state.phase !== 'ARCHITECT') return [];

  const N = namer(state);
  const analysis = analyzeGraph(state);
  const nodes = Object.values(analysis);
  const projection = simulateQuarter(state);
  const hints: Hint[] = [];

  if (projection.cash <= 0) {
    hints.push({ tone: 'danger', text: `This board ends the quarter at ${money(projection.cash)}: bankrupt. Dismantle a costly station or lower HITL levels.` });
  }
  for (const a of nodes.filter((n) => n.risk !== null && n.risk > INCIDENT_RISK_THRESHOLD)) {
    hints.push({
      tone: 'danger',
      text: `${a.def.name} will cause an incident (risk ${a.risk!.toFixed(2)} > ${INCIDENT_RISK_THRESHOLD}). Raise its HITL, put ${N('ai_guardrails')} upstream, or feed it cleaner data (${N('data_etl_pipeline')}).`,
    });
  }
  for (const a of nodes.filter((n) => n.bottlenecked)) {
    hints.push({ tone: 'warn', text: starvedText(a) });
  }
  if (state.quarter < COMMODITIZATION_QUARTER) {
    const doomed = Object.values(analyzeGraph({ ...state, quarter: COMMODITIZATION_QUARTER })).filter((a) => a.health === 'COMMODITIZED');
    if (doomed.length) {
      hints.push({
        tone: state.quarter >= COMMODITIZATION_QUARTER - 2 ? 'warn' : 'tip',
        text: `In Q${COMMODITIZATION_QUARTER} a lab model commoditizes thin wrappers. Connect ${N('ai_fine_tuned_slm')} or ${N('biz_flywheel_product')} to ${doomed[0].def.name} before then.`,
      });
    }
  } else {
    const hit = nodes.find((a) => a.health === 'COMMODITIZED');
    if (hit) hints.push({ tone: 'warn', text: `${hit.def.name} is commoditized (${pct(COMMODITIZED_FACTOR)} growth). Anchor it with ${N('ai_fine_tuned_slm')} or ${N('biz_flywheel_product')}.` });
  }
  if (projection.grossMargin < 50 && !state.nodes.some((n) => n.nodeDefId === CACHE_ID)) {
    hints.push({ tone: 'tip', text: `Token costs are eating your margin (${projection.grossMargin}% next quarter). ${N(CACHE_ID)} cuts inference cost by ${pct(1 - CACHE_ROUTING_DISCOUNT)}.` });
  }
  const layers = new Set(nodes.map((a) => a.def.layer));
  const missing = (['DATA', 'AI_CONTROL', 'BUSINESS_PRODUCT'] as const).filter((l) => !layers.has(l));
  if (missing.length) {
    hints.push({ tone: 'tip', text: `Investors score org balance: build at least one ${missing.map((l) => LAYER_LABEL[l]).join(' and one ')} station.` });
  }
  hints.push(...verticalTips(state, N));
  if (state.sprintPoints >= 2 && projection.cash > 0) {
    hints.push({ tone: 'tip', text: `${state.sprintPoints} Sprint Points left this quarter. Unspent points do not carry over.` });
  }
  if (!hints.some((h) => h.tone === 'danger' || h.tone === 'warn')) {
    hints.push({ tone: 'ok', text: 'No problems on the floor. Press Simulate to run the quarter.' });
  }
  return hints.slice(0, limit);
}

/** "Fix now" problems on the floor (projected bankruptcy, incidents), surfaced as Inbox alert cards. */
export function criticalAlerts(state: GameState): Hint[] {
  return hintsFor(state, Infinity).filter((h) => h.tone === 'danger');
}

function starvedText(a: NodeAnalysis): string {
  const need = a.def.requiredInputLayer === 'NONE' ? 'an input' : `a ${LAYER_LABEL[a.def.requiredInputLayer]} input`;
  return `${a.def.name} is bottlenecked (${pct(BOTTLENECK_FACTOR)} output): it needs ${need}. Drag a cable into its left port.`;
}

function verticalTips(state: GameState, N: Namer): Hint[] {
  const v = VERTICALS[state.vertical];
  if (state.vertical === 'FINTECH_HEALTH' && state.trustScore < 75) {
    return [{ tone: 'tip', text: `${v.name}: incidents cost ${v.incidentTrustFactor}x trust here. ${N('ai_guardrails', 'data_pii_vault')} and higher HITL protect your Trust target.` }];
  }
  if (state.vertical === 'INDUSTRIAL' && state.moatScore < 60) {
    return [{ tone: 'tip', text: `${v.name}: moat gains count ${v.moatImpactFactor}x here. ${N('data_feedback_lake', 'ai_fine_tuned_slm', 'biz_flywheel_product')} build it fastest.` }];
  }
  if (state.vertical === 'B2B_SAAS' && state.arr < 3_000_000 && state.quarter >= 3) {
    return [{ tone: 'tip', text: `${v.name}: revenue products (${N('biz_core_ai_feature', 'biz_outbound_sdr', 'biz_support_agent')}) drive the ARR target once your data is clean.` }];
  }
  if (state.vertical === 'CONSUMER_AI' && state.trustScore < 60) {
    return [{ tone: 'tip', text: `${v.name}: growth runs ${v.growthFactor}x but incidents cost ${v.incidentTrustFactor}x trust. ${N('ai_guardrails')} and higher HITL keep the hype from blowing up.` }];
  }
  if (state.vertical === 'GOVTECH' && incidentCount(state) === 0 && state.trustScore < 80) {
    return [{ tone: 'tip', text: `${v.name}: a single incident fails the target and costs ${v.incidentTrustFactor}x trust. Keep every station under the risk threshold with ${N('ai_guardrails', 'data_pii_vault')} and HITL.` }];
  }
  if (state.vertical === 'RETAIL_ECOM' && state.grossMargin < 80) {
    return [{ tone: 'tip', text: `${v.name}: margin is the target. ${N('ai_semantic_cache', 'ai_fine_tuned_slm')} cut token COGS the most.` }];
  }
  return [];
}
