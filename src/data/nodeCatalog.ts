import type { NodeDefinition, NodeLayer } from '../types/game';

type Row = [
  id: string,
  name: string,
  layer: NodeLayer,
  unlockQuarter: number,
  capitalCost: number,
  sprintCost: number,
  quarterlyOpEx: number,
  tokenCostPerUnit: number,
  impact: [data: number, trust: number, moat: number],
  arrGrowthMultiplier: number,
  hitlConfigurable: boolean,
  requiredInputLayer: NodeDefinition['requiredInputLayer'],
  maxInputs: number,
  maxOutputs: number,
  description: string,
];

// SRD Section 5, one row per table line (same column order).
const ROWS: Row[] = [
  ['data_raw_crm', 'Raw CRM / ERP Dump', 'DATA', 1, 0, 0, 10_000, 0, [5, 0, 0], 1.0, false, 'NONE', 0, 3,
    'Unnormalised customer and ERP exports. Cheap, noisy, but it is a start.'],
  ['data_etl_pipeline', 'ETL & Schema Normalizer', 'DATA', 1, 80_000, 3, 25_000, 0, [25, 5, 0], 1.05, false, 'NONE', 1, 4,
    'Cleans and normalises raw sources into a governed schema.'],
  ['data_vector_store', 'Vector Store & Hybrid Search', 'DATA', 2, 100_000, 3, 35_000, 0.05, [15, 0, 5], 1.1, false, 'DATA', 2, 4,
    'Embeds curated data for retrieval-augmented generation.'],
  ['data_pii_vault', 'Zero-Data-Retention Vault', 'DATA', 2, 90_000, 2, 30_000, 0, [10, 20, 0], 1.0, false, 'DATA', 1, 3,
    'Tokenises PII so nothing sensitive reaches model providers.'],
  ['data_feedback_lake', 'Proprietary Feedback Lake', 'DATA', 4, 150_000, 4, 45_000, 0.1, [20, 0, 20], 1.15, false, 'DATA', 2, 5,
    'Captures usage and correction signals competitors cannot copy.'],
  ['ai_frontier_wrapper', 'Frontier LLM API Wrapper', 'AI_CONTROL', 1, 20_000, 1, 15_000, 3.5, [0, 0, 0], 1.2, true, 'DATA', 2, 3,
    'Thin wrapper over a frontier model API. Fast to ship, easy to copy.'],
  ['ai_guardrails', 'Guardrails & Confidence Router', 'AI_CONTROL', 2, 75_000, 2, 20_000, 0.3, [0, 15, 0], 1.05, true, 'AI_CONTROL', 2, 3,
    'Filters low-confidence output and routes it to humans. Cuts incident risk downstream.'],
  ['ai_semantic_cache', 'Semantic Cache & Model Router', 'AI_CONTROL', 3, 110_000, 3, 25_000, 0.15, [0, 0, 0], 1.0, false, 'DATA', 3, 5,
    'Caches similar queries and routes to cheaper models. Cuts inference COGS by 55%.'],
  ['ai_fine_tuned_slm', 'Domain Fine-Tuned SLM', 'AI_CONTROL', 5, 180_000, 4, 40_000, 0.3, [5, 5, 25], 1.3, true, 'DATA', 2, 4,
    'A small model tuned on your domain data. Cheap to run, hard to copy.'],
  ['ai_agent_orchestrator', 'Multi-Agent Orchestrator', 'AI_CONTROL', 6, 220_000, 5, 55_000, 1.8, [0, 10, 15], 1.4, true, 'AI_CONTROL', 3, 4,
    'Coordinates specialist agents across multi-step workflows.'],
  ['biz_team_copilots', 'Internal Team Copilots', 'BUSINESS_PRODUCT', 1, 40_000, 1, 30_000, 0.2, [0, 0, 0], 1.1, false, 'AI_CONTROL', 1, 1,
    'Sanctioned internal assistants. Grants +2 max Sprint Points.'],
  ['biz_support_agent', 'Autonomous Support Agent', 'BUSINESS_PRODUCT', 2, 70_000, 2, 20_000, 0.6, [0, -5, 0], 1.15, true, 'AI_CONTROL', 1, 2,
    'Resolves customer tickets end to end. Low HITL is risky in public.'],
  ['biz_outbound_sdr', 'AI Outbound SDR Engine', 'BUSINESS_PRODUCT', 2, 80_000, 2, 25_000, 0.8, [0, -10, 0], 1.25, true, 'AI_CONTROL', 1, 2,
    'Automated prospecting at scale. Grows pipeline, annoys some buyers.'],
  ['biz_core_ai_feature', 'Core Product AI Feature', 'BUSINESS_PRODUCT', 3, 140_000, 4, 40_000, 2.2, [0, 0, 5], 1.35, true, 'AI_CONTROL', 2, 2,
    'AI built into the core product experience customers pay for.'],
  ['biz_flywheel_product', 'Data Flywheel Product', 'BUSINESS_PRODUCT', 6, 250_000, 5, 60_000, 1.1, [10, 10, 30], 1.6, true, 'AI_CONTROL', 3, 2,
    'Every customer interaction improves the product for every other customer.'],
];

export const NODE_CATALOG: NodeDefinition[] = ROWS.map(
  ([id, name, layer, unlockQuarter, capitalCost, sprintCost, quarterlyOpEx, tokenCostPerUnit, [d, t, m], arrGrowthMultiplier,
    hitlConfigurable, requiredInputLayer, maxInputs, maxOutputs, description]) => ({
    id, name, layer, unlockQuarter, capitalCost, sprintCost, quarterlyOpEx, tokenCostPerUnit,
    baseImpact: {
      dataReadinessDelta: d,
      trustScoreDelta: t,
      moatScoreDelta: m,
      arrGrowthMultiplier,
      // SRD note under Section 5: copilots grant +2 maxSprintPoints.
      sprintBonus: id === 'biz_team_copilots' ? 2 : 0,
    },
    requiredInputLayer, hitlConfigurable, maxInputs, maxOutputs, description,
  }),
);

export const NODE_BY_ID: Record<string, NodeDefinition> = Object.fromEntries(NODE_CATALOG.map((d) => [d.id, d]));

export function getNodeDef(id: string): NodeDefinition {
  const def = NODE_BY_ID[id];
  if (!def) throw new Error(`Unknown node definition: ${id}`);
  return def;
}
