import type { VerticalId } from '../types/game';

// SRD-given constants.
export const TOTAL_QUARTERS = 12;
export const HITL_COST_PER_NODE = 35_000; // SRD 3.3.3
export const CACHE_ROUTING_DISCOUNT = 0.45; // SRD 3.3.2
export const HALLUCINATION_QUALITY_FLOOR = 45; // SRD 3.2.2
export const INCIDENT_RISK_THRESHOLD = 0.55; // SRD 3.2.4
export const INCIDENT_TRUST_MIN = 8; // SRD 3.2.4
export const INCIDENT_TRUST_MAX = 15;
export const INCIDENT_ARR_FACTOR = 0.5; // SRD 3.2.4
export const BOTTLENECK_FACTOR = 0.2; // SRD 3.1.4
export const DELETE_REFUND_RATE = 0.5; // SRD 4.2.1
export const DELETE_SPRINT_COST = 1; // SRD 4.2.2
export const DEFAULT_HITL = 50;
/** Starter wrapper HITL: 70 keeps every vertical's untouched Q1 board under the incident threshold (Industrial lands at 0.54). */
export const STARTER_HITL = 70;

// ponytail: balance knobs NOT in the SRD. Each one fills a gap in the spec;
// Tune here; balance.test.ts guards the outcomes.

/** SRD token costs ($3.50/unit with unit = ARR/1000) make COGS ~1% of revenue, so
 *  the semantic cache would be pointless and margin can never go negative
 *  (Verification Gate 1). Scaling by 25 puts the starter wrapper at ~35% COGS. */
export const TOKEN_COST_SCALE = 25;
/** Node base impacts are applied every quarter at this rate (+20 Data => +3/qtr). */
export const IMPACT_RATE = 0.15;
/** Quarterly ARR growth contributed by a node = (arrGrowthMultiplier - 1) * GROWTH_SCALE. */
export const GROWTH_SCALE = 0.25;
/** Ceiling for quarterly ARR growth; raw growth saturates as CAP * (1 - e^(-raw/CAP)). */
export const GROWTH_CAP = 0.3;
/** Growth factor for a wrapper commoditised by the Q5 lab-model release. */
export const COMMODITIZED_FACTOR = 0.25;
/** Risk multiplier for nodes with a Guardrails node upstream (or that are guardrails). */
export const GUARDRAIL_RISK_MULTIPLIER = 0.6;
/** Quarter from which thin wrappers become commoditised (SRD event_q5). */
export const COMMODITIZATION_QUARTER = 5;
/** From the commoditization quarter, competitors close the gap: Moat erodes this much per quarter. */
export const MOAT_DECAY_PER_QUARTER = 1;
/** Event margin bonuses cut inference COGS but leave at least this share of it: tokens are never free,
 *  so the cache and lean boards keep mattering (without it, late-game margin pinned at 100%). */
export const EVENT_COGS_FLOOR = 0.5;

export interface VerticalPreset {
  id: VerticalId;
  name: string;
  tagline: string;
  cash: number;
  arr: number;
  dataReadiness: number;
  trustScore: number;
  moatScore: number;
  sprintPoints: number;
  /** What winning looks like in this vertical, shown on the start screen and in the Goals tab. */
  objective: string;
  /** The vertical's rule twist in plain words. */
  rule: string;
  growthFactor: number; // multiplies quarterly ARR growth
  incidentTrustFactor: number; // multiplies trust lost per incident
  moatImpactFactor: number; // multiplies per-quarter moat gains from nodes
  /** Vertical-specific win targets (also listed in the Goals tab). */
  targets: { metric: 'arr' | 'grossMargin' | 'trustScore' | 'moatScore' | 'dataReadiness' | 'incidents'; label: string; min?: number; max?: number }[];
}

// ponytail: the SRD names three verticals but gives no numbers; these are my defaults.
export const VERTICALS: Record<VerticalId, VerticalPreset> = {
  B2B_SAAS: {
    id: 'B2B_SAAS', name: 'B2B SaaS', tagline: 'Workflow software for mid-market teams. Balanced start.',
    cash: 1_500_000, arr: 600_000, dataReadiness: 35, trustScore: 50, moatScore: 10, sprintPoints: 6,
    objective: 'Scale revenue profitably: IPO with $3M+ ARR and a gross margin above 60%.',
    rule: 'Standard rules. Growth is the prize, but token costs grow with revenue.',
    growthFactor: 1, incidentTrustFactor: 1, moatImpactFactor: 1,
    targets: [
      { metric: 'arr', label: 'ARR at least $3M', min: 3_000_000 },
      { metric: 'grossMargin', label: 'Gross margin above 60%', min: 60 },
    ],
  },
  FINTECH_HEALTH: {
    id: 'FINTECH_HEALTH', name: 'FinTech / Health', tagline: 'Regulated buyers. More runway, less trust, CISO audits.',
    cash: 1_800_000, arr: 500_000, dataReadiness: 30, trustScore: 40, moatScore: 10, sprintPoints: 6,
    objective: 'Earn regulator-grade trust: IPO with Trust 75+ and at most one incident.',
    rule: 'Regulated: each incident costs 1.5x the trust, and a CISO audit lands in Q3.',
    growthFactor: 1, incidentTrustFactor: 1.5, moatImpactFactor: 1,
    targets: [
      { metric: 'trustScore', label: 'Trust at least 75', min: 75 },
      { metric: 'incidents', label: 'At most 1 incident', max: 1 },
    ],
  },
  INDUSTRIAL: {
    id: 'INDUSTRIAL', name: 'Industrial', tagline: 'Messy OT data, patient customers, defensible niche.',
    cash: 1_600_000, arr: 450_000, dataReadiness: 25, trustScore: 55, moatScore: 15, sprintPoints: 6,
    objective: 'Build a defensible data moat: IPO with Moat 60+ and Data Readiness 70+.',
    rule: 'Messy OT data means a low Data start, but every moat gain counts 2.25x.',
    // 2.25 (was 1.5): at 1.5 no scripted strategy reached Moat 60; more cash instead let bots overbuild into bankruptcy.
    growthFactor: 1, incidentTrustFactor: 1, moatImpactFactor: 2.25,
    targets: [
      { metric: 'moatScore', label: 'Moat at least 60', min: 60 },
      { metric: 'dataReadiness', label: 'Data Readiness at least 70', min: 70 },
    ],
  },
  // ponytail: the three verticals below are not in the SRD; they reuse the same three knobs.
  CONSUMER_AI: {
    id: 'CONSUMER_AI', name: 'Consumer AI', tagline: 'A viral app for millions of users. Fast growth, fickle trust.',
    // moatScore 25 (was 12): a viral installed base. Keeps careful play at a B once event margin bonuses stopped pinning margin at 100%.
    cash: 1_300_000, arr: 400_000, dataReadiness: 40, trustScore: 45, moatScore: 25, sprintPoints: 6,
    objective: 'Ride the hype without blowing up: IPO with $1.5M+ ARR and Trust 70+.',
    rule: 'Viral: ARR grows 1.25x faster, but every public incident costs 1.25x the trust.',
    growthFactor: 1.25, incidentTrustFactor: 1.25, moatImpactFactor: 1,
    targets: [
      { metric: 'arr', label: 'ARR at least $1.5M', min: 1_500_000 },
      { metric: 'trustScore', label: 'Trust at least 70', min: 70 },
    ],
  },
  GOVTECH: {
    id: 'GOVTECH', name: 'GovTech', tagline: 'Public agencies. Slow procurement, deep pockets, zero tolerance.',
    cash: 1_800_000, arr: 550_000, dataReadiness: 30, trustScore: 60, moatScore: 15, sprintPoints: 6,
    objective: 'Win public trust: IPO with zero incidents and Trust 80+.',
    rule: 'Procurement: ARR grows 0.9x as fast and incidents cost 2x the trust, but contracts stick, so moat gains count 1.25x.',
    growthFactor: 0.9, incidentTrustFactor: 2, moatImpactFactor: 1.25,
    targets: [
      { metric: 'incidents', label: 'Zero incidents', max: 0 },
      { metric: 'trustScore', label: 'Trust at least 80', min: 80 },
    ],
  },
  RETAIL_ECOM: {
    id: 'RETAIL_ECOM', name: 'Retail & E-commerce', tagline: 'Clickstream-rich shops. Great data, thin margins, fast copycats.',
    cash: 1_400_000, arr: 700_000, dataReadiness: 50, trustScore: 50, moatScore: 5, sprintPoints: 6,
    objective: 'Win on unit economics: IPO with $4M+ ARR at a gross margin above 80%.',
    rule: 'Copycats: moat gains count only 0.75x, but rich clickstream data gives a high Data start and 1.1x growth.',
    growthFactor: 1.1, incidentTrustFactor: 1, moatImpactFactor: 0.75,
    targets: [
      { metric: 'arr', label: 'ARR at least $4M', min: 4_000_000 },
      { metric: 'grossMargin', label: 'Gross margin above 80%', min: 80 },
    ],
  },
};
