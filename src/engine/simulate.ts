import type { GameState, QuarterReport, QuarterSnapshot } from '../types/game';
import {
  BOTTLENECK_FACTOR,
  CACHE_ROUTING_DISCOUNT,
  EVENT_COGS_FLOOR,
  COMMODITIZED_FACTOR,
  GROWTH_CAP,
  GROWTH_SCALE,
  HITL_COST_PER_NODE,
  IMPACT_RATE,
  INCIDENT_ARR_FACTOR,
  INCIDENT_RISK_THRESHOLD,
  INCIDENT_TRUST_MAX,
  INCIDENT_TRUST_MIN,
  MOAT_DECAY_PER_QUARTER,
  COMMODITIZATION_QUARTER,
  TOKEN_COST_SCALE,
  VERTICALS,
  TOTAL_QUARTERS,
} from './config';
import { analyzeGraph } from './graph';

/** Small seeded PRNG so a given seed + board always produces the same quarter. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp100 = (v: number) => Math.min(100, Math.max(0, v));

/** SRD 3.4 */
export function valuationOf(arr: number, moatScore: number, grossMargin: number, trustScore: number): number {
  const multiple = 4 + moatScore / 20 + grossMargin / 25 + trustScore / 50;
  return Math.max(0, Math.round(arr * multiple));
}

export function snapshotOf(state: GameState, incidents: string[] = []): QuarterSnapshot {
  return {
    quarter: state.quarter,
    cash: state.cash,
    arr: state.arr,
    grossMargin: state.grossMargin,
    valuation: valuationOf(state.arr, state.moatScore, state.grossMargin, state.trustScore),
    dataReadiness: state.dataReadiness,
    trustScore: state.trustScore,
    moatScore: state.moatScore,
    incidents,
  };
}

/**
 * Pure, deterministic quarter pipeline (SRD Section 3). Does not mutate `state`.
 * Order: graph analysis -> hallucination/risk -> unit economics -> ARR growth ->
 * stat impacts -> valuation/snapshot -> end-of-run checks.
 */
export function simulateQuarter(state: GameState): GameState {
  const analysis = analyzeGraph(state);
  const vertical = VERTICALS[state.vertical];
  const rng = mulberry32(state.seed * 31 + state.quarter * 7919);

  // 1-2. Health, quality and incidents (SRD 3.1, 3.2).
  const incidents: string[] = [];
  const incidentFactor = new Map<string, number>();
  let trustHit = 0;
  for (const node of state.nodes) {
    const a = analysis[node.instanceId];
    if (a.risk !== null && a.risk > INCIDENT_RISK_THRESHOLD) {
      const hit = INCIDENT_TRUST_MIN + Math.floor(rng() * (INCIDENT_TRUST_MAX - INCIDENT_TRUST_MIN + 1));
      trustHit += Math.round(hit * vertical.incidentTrustFactor);
      incidentFactor.set(node.instanceId, INCIDENT_ARR_FACTOR);
      incidents.push(`Incident on ${a.def.name}: Hallucinated output reached client.`);
    }
  }

  // 3. Unit economics (SRD 3.3).
  const revenue = state.arr / 4;
  const volume = state.arr / 1000;
  const cacheActive = state.nodes.some((n) => n.nodeDefId === 'ai_semantic_cache' && !analysis[n.instanceId].bottlenecked);
  const routingDiscount = cacheActive ? CACHE_ROUTING_DISCOUNT : 1;

  let cogs = 0;
  let opexFixed = 0;
  let opexHitl = 0;
  for (const node of state.nodes) {
    const a = analysis[node.instanceId];
    const def = a.def;
    opexFixed += def.quarterlyOpEx;
    if (def.hitlConfigurable) opexHitl += (node.hitlLevel / 100) * HITL_COST_PER_NODE;
    // A product with no AI input bypasses AI processing: no token cost (SRD 3.1.1).
    const bypass = def.layer === 'BUSINESS_PRODUCT' && a.bottlenecked;
    if (def.tokenCostPerUnit > 0 && !bypass) {
      const activity = a.bottlenecked ? BOTTLENECK_FACTOR : 1;
      cogs += volume * def.tokenCostPerUnit * TOKEN_COST_SCALE * routingDiscount * activity;
    }
  }
  // Event-driven margin shifts are applied as COGS adjustments so cash stays consistent.
  const marginShift = state.marginModifiers.reduce((sum, m) => sum + m.delta, 0);
  cogs = Math.max(cogs * EVENT_COGS_FLOOR, cogs - (marginShift / 100) * revenue);

  const totalSpend = opexFixed + cogs + opexHitl;
  const grossMargin = revenue > 0 ? Math.round(((revenue - cogs) / revenue) * 1000) / 10 : 0;
  const cash = Math.round(state.cash + revenue - totalSpend);

  // 4. ARR growth. ponytail: growth model is mine; the SRD gives multipliers but no formula.
  let growthRate = 0;
  for (const node of state.nodes) {
    const a = analysis[node.instanceId];
    const healthFactor =
      a.health === 'BOTTLENECKED' ? BOTTLENECK_FACTOR : a.health === 'COMMODITIZED' ? COMMODITIZED_FACTOR : 1;
    const bypass = a.def.layer === 'BUSINESS_PRODUCT' && a.bottlenecked;
    const moatFactor = bypass ? 1 : 1 + state.moatScore / 100; // bypass = zero moat scaling
    growthRate +=
      (a.def.baseImpact.arrGrowthMultiplier - 1) * GROWTH_SCALE * healthFactor * (incidentFactor.get(node.instanceId) ?? 1) * moatFactor;
  }
  // Diminishing returns: quarterly growth saturates toward GROWTH_CAP instead of compounding without bound.
  growthRate = GROWTH_CAP * (1 - Math.exp(-growthRate / GROWTH_CAP)) * vertical.growthFactor;
  const arr = Math.max(0, Math.round(state.arr * (1 + growthRate)));

  // 5. Stat impacts, applied every quarter at IMPACT_RATE.
  let dData = 0;
  let dTrust = -trustHit;
  let dMoat = 0;
  for (const node of state.nodes) {
    const a = analysis[node.instanceId];
    const k = IMPACT_RATE * (a.bottlenecked ? BOTTLENECK_FACTOR : 1);
    dData += a.def.baseImpact.dataReadinessDelta * k;
    dTrust += a.def.baseImpact.trustScoreDelta * k;
    const moatGain = a.def.baseImpact.moatScoreDelta;
    dMoat += moatGain * k * (moatGain > 0 ? vertical.moatImpactFactor : 1);
  }
  if (state.quarter >= COMMODITIZATION_QUARTER) dMoat -= MOAT_DECAY_PER_QUARTER;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const dataReadiness = round1(clamp100(state.dataReadiness + dData));
  const trustScore = round1(clamp100(state.trustScore + dTrust));
  const moatScore = round1(clamp100(state.moatScore + dMoat));

  const report: QuarterReport = {
    quarter: state.quarter,
    revenue: Math.round(revenue),
    cogsInference: Math.round(cogs),
    opexFixed: Math.round(opexFixed),
    opexHitl: Math.round(opexHitl),
    totalSpend: Math.round(totalSpend),
    arrBefore: state.arr,
    arrAfter: arr,
    growthRate: Math.round(growthRate * 1000) / 1000,
    incidents,
    deltas: {
      dataReadiness: round1(dataReadiness - state.dataReadiness),
      trustScore: round1(trustScore - state.trustScore),
      moatScore: round1(moatScore - state.moatScore),
      cash: cash - state.cash,
    },
  };

  const next: GameState = {
    ...state,
    cash,
    arr,
    grossMargin,
    dataReadiness,
    trustScore,
    moatScore,
    nodes: state.nodes.map((n) => ({ ...n, healthState: analysis[n.instanceId].health })),
    marginModifiers: state.marginModifiers
      .map((m) => ({ ...m, quartersLeft: m.quartersLeft === null ? null : m.quartersLeft - 1 }))
      .filter((m) => m.quartersLeft === null || m.quartersLeft > 0),
    lastReport: report,
  };

  // 6. Snapshot + end-of-run checks.
  next.history = [...state.history, snapshotOf(next, incidents)];
  if (cash <= 0) {
    next.phase = 'GAME_OVER';
    next.gameOverReason = 'BANKRUPTCY';
  } else if (state.quarter >= TOTAL_QUARTERS) {
    next.phase = 'GAME_OVER';
    next.gameOverReason = 'IPO_EXIT';
  } else {
    next.phase = 'SUMMARY';
  }
  return next;
}
