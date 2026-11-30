// Section 2 of the SRD, verbatim, plus clearly marked engine extensions.

export type GamePhase = 'ARCHITECT' | 'EVENT' | 'SIMULATING' | 'SUMMARY' | 'GAME_OVER';
export type VerticalId = 'B2B_SAAS' | 'FINTECH_HEALTH' | 'INDUSTRIAL' | 'CONSUMER_AI' | 'GOVTECH' | 'RETAIL_ECOM';
export type NodeLayer = 'DATA' | 'AI_CONTROL' | 'BUSINESS_PRODUCT';
export type NodeHealth = 'OPTIMAL' | 'BOTTLENECKED' | 'HALLUCINATING' | 'COMMODITIZED';

export interface BaseImpact {
  dataReadinessDelta: number;
  trustScoreDelta: number;
  moatScoreDelta: number;
  arrGrowthMultiplier: number;
  sprintBonus: number;
}

export interface NodeDefinition {
  id: string;
  name: string;
  layer: NodeLayer;
  unlockQuarter: number;
  capitalCost: number;
  sprintCost: number;
  quarterlyOpEx: number;
  tokenCostPerUnit: number; // Applied against active unit volume (ARR / 1000)
  baseImpact: BaseImpact;
  requiredInputLayer: 'NONE' | 'DATA' | 'AI_CONTROL';
  hitlConfigurable: boolean;
  maxInputs: number;
  maxOutputs: number;
  description: string;
}

export interface CanvasNode {
  instanceId: string;
  nodeDefId: string;
  position: { x: number; y: number };
  hitlLevel: number; // Range: 0 to 100 (Default: 50)
  healthState: NodeHealth;
}

export interface CanvasEdge {
  id: string;
  sourceInstanceId: string;
  targetInstanceId: string;
  animated: boolean;
}

export interface EventOption {
  label: string;
  description: string;
  effect: (state: GameState) => Partial<GameState>;
  statDeltasText: string;
  /**
   * Extension: how many quarters a grossMargin change from `effect` lasts.
   * undefined = permanent. Gross margin is recomputed every quarter, so the
   * engine turns grossMargin deltas into COGS modifiers (see MarginModifier).
   */
  marginEffectQuarters?: number;
}

export interface DecisionEvent {
  id: string;
  title: string;
  source: string;
  triggerQuarter?: number;
  triggerCondition?: (state: GameState) => boolean;
  body: string;
  options: [EventOption, EventOption];
}

export interface QuarterSnapshot {
  quarter: number;
  cash: number;
  arr: number;
  grossMargin: number;
  valuation: number;
  dataReadiness: number;
  trustScore: number;
  moatScore: number;
  incidents: string[];
}

// ---- Extensions (not in SRD Section 2; needed to make the SRD rules work) ----

/** A gross-margin shift from an event, applied as a COGS adjustment. */
export interface MarginModifier {
  source: string;
  delta: number; // percentage points of gross margin
  quartersLeft: number | null; // null = permanent
}

/** Itemised result of the last simulated quarter, shown in the SUMMARY phase. */
export interface QuarterReport {
  quarter: number;
  revenue: number;
  cogsInference: number;
  opexFixed: number;
  opexHitl: number;
  totalSpend: number;
  arrBefore: number;
  arrAfter: number;
  growthRate: number;
  incidents: string[];
  deltas: { dataReadiness: number; trustScore: number; moatScore: number; cash: number };
}

/** Full state at the start of a quarter (before events), used by Rewind & Pivot. */
export type TimelineEntry = Omit<GameState, 'timeline' | 'activeEvents' | 'lastReport'>;

export interface GameState {
  quarter: number;
  phase: GamePhase;
  vertical: VerticalId;
  cash: number;
  arr: number;
  grossMargin: number;
  sprintPoints: number;
  maxSprintPoints: number;
  dataReadiness: number;
  trustScore: number;
  moatScore: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  history: QuarterSnapshot[];
  activeEvents: DecisionEvent[];
  resolvedEvents: string[];
  gameOverReason: 'BANKRUPTCY' | 'IPO_EXIT' | null;
  // Extensions
  seed: number; // deterministic RNG seed for incident severity
  marginModifiers: MarginModifier[];
  timeline: TimelineEntry[];
  lastReport: QuarterReport | null;
}
