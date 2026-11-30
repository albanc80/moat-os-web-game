import { getNodeDef } from '../data/nodeCatalog';
import type { CanvasEdge, CanvasNode, GameState, NodeDefinition, NodeHealth, NodeLayer } from '../types/game';
import {
  BOTTLENECK_FACTOR,
  COMMODITIZATION_QUARTER,
  GUARDRAIL_RISK_MULTIPLIER,
  HALLUCINATION_QUALITY_FLOOR,
} from './config';

export type Check = { ok: true } | { ok: false; reason: string };

/**
 * SRD 3.1.1 lists DATA -> AI/BIZ and AI -> AI/BIZ. DATA -> DATA is added because
 * the Vector Store, PII Vault and Feedback Lake all require a DATA input.
 */
const ALLOWED_TARGETS: Record<NodeLayer, NodeLayer[]> = {
  DATA: ['DATA', 'AI_CONTROL', 'BUSINESS_PRODUCT'],
  AI_CONTROL: ['AI_CONTROL', 'BUSINESS_PRODUCT'],
  BUSINESS_PRODUCT: [],
};

export const LAYER_LABEL: Record<NodeLayer, string> = {
  DATA: 'Data',
  AI_CONTROL: 'AI / Control',
  BUSINESS_PRODUCT: 'Business / Product',
};

function reaches(edges: CanvasEdge[], from: string, to: string): boolean {
  const stack = [from];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of edges) if (e.sourceInstanceId === id) stack.push(e.targetInstanceId);
  }
  return false;
}

export function canConnect(nodes: CanvasNode[], edges: CanvasEdge[], sourceId: string, targetId: string): Check {
  if (sourceId === targetId) return { ok: false, reason: 'A node cannot connect to itself.' };
  const source = nodes.find((n) => n.instanceId === sourceId);
  const target = nodes.find((n) => n.instanceId === targetId);
  if (!source || !target) return { ok: false, reason: 'Unknown node.' };
  const s = getNodeDef(source.nodeDefId);
  const t = getNodeDef(target.nodeDefId);
  if (!ALLOWED_TARGETS[s.layer].includes(t.layer)) {
    return { ok: false, reason: `${LAYER_LABEL[s.layer]} nodes cannot feed ${LAYER_LABEL[t.layer]} nodes.` };
  }
  if (edges.some((e) => e.sourceInstanceId === sourceId && e.targetInstanceId === targetId)) {
    return { ok: false, reason: 'These nodes are already connected.' };
  }
  if (edges.filter((e) => e.sourceInstanceId === sourceId).length >= s.maxOutputs) {
    return { ok: false, reason: `${s.name} has no free outputs (max ${s.maxOutputs}).` };
  }
  if (edges.filter((e) => e.targetInstanceId === targetId).length >= t.maxInputs) {
    return { ok: false, reason: `${t.name} has no free inputs (max ${t.maxInputs}).` };
  }
  if (reaches(edges, targetId, sourceId)) return { ok: false, reason: 'That connection would create a loop.' };
  return { ok: true };
}

export interface NodeAnalysis {
  def: NodeDefinition;
  inputIds: string[];
  bottlenecked: boolean;
  /** Effective incoming quality Q_j = dataReadiness + fan-in average of upstream quality bonuses. */
  quality: number;
  /** Quality bonus this node passes downstream (own dataReadinessDelta + fan-in average). */
  qualityBonus: number;
  guarded: boolean;
  /** Incident risk R_j for HITL-configurable AI/BIZ nodes; null for nodes that cannot cause incidents. */
  risk: number | null;
  health: NodeHealth;
}

const MOAT_ANCHORS = new Set(['ai_fine_tuned_slm', 'biz_flywheel_product']);

/** Pure topology + health analysis of the current board (SRD 3.1 and 3.2). */
export function analyzeGraph(state: Pick<GameState, 'nodes' | 'edges' | 'dataReadiness' | 'quarter'>): Record<string, NodeAnalysis> {
  const byId = new Map(state.nodes.map((n) => [n.instanceId, n]));
  const inputs = new Map<string, string[]>();
  const outputs = new Map<string, string[]>();
  for (const n of state.nodes) {
    inputs.set(n.instanceId, []);
    outputs.set(n.instanceId, []);
  }
  for (const e of state.edges) {
    if (!byId.has(e.sourceInstanceId) || !byId.has(e.targetInstanceId)) continue;
    inputs.get(e.targetInstanceId)!.push(e.sourceInstanceId);
    outputs.get(e.sourceInstanceId)!.push(e.targetInstanceId);
  }
  const defOf = (id: string) => getNodeDef(byId.get(id)!.nodeDefId);

  const closure = (adj: Map<string, string[]>) => {
    const memo = new Map<string, Set<string>>();
    const visit = (id: string): Set<string> => {
      const hit = memo.get(id);
      if (hit) return hit;
      const out = new Set<string>();
      memo.set(id, out); // graph is acyclic; set early as a guard anyway
      for (const next of adj.get(id)!) {
        out.add(next);
        for (const x of visit(next)) out.add(x);
      }
      return out;
    };
    return visit;
  };
  const ancestors = closure(inputs);
  const descendants = closure(outputs);

  const isBottlenecked = (id: string) => {
    const req = defOf(id).requiredInputLayer;
    return req !== 'NONE' && !inputs.get(id)!.some((i) => defOf(i).layer === req);
  };

  const bonusMemo = new Map<string, number>();
  const avgUpstreamBonus = (id: string): number => {
    const ins = inputs.get(id)!;
    return ins.length ? ins.reduce((sum, i) => sum + bonus(i), 0) / ins.length : 0;
  };
  const bonus = (id: string): number => {
    const hit = bonusMemo.get(id);
    if (hit !== undefined) return hit;
    bonusMemo.set(id, 0);
    const own = defOf(id).baseImpact.dataReadinessDelta * (isBottlenecked(id) ? BOTTLENECK_FACTOR : 1);
    const value = own + avgUpstreamBonus(id);
    bonusMemo.set(id, value);
    return value;
  };

  const result: Record<string, NodeAnalysis> = {};
  for (const node of state.nodes) {
    const id = node.instanceId;
    const def = defOf(id);
    const bottlenecked = isBottlenecked(id);
    const quality = state.dataReadiness + avgUpstreamBonus(id);
    const anc = ancestors(id);
    const guarded = def.id === 'ai_guardrails' || [...anc].some((a) => defOf(a).id === 'ai_guardrails');

    let risk: number | null = null;
    if (def.hitlConfigurable && def.layer !== 'DATA') {
      const raw = ((100 - quality) * 0.6 + (100 - node.hitlLevel) * 0.4) / 100;
      risk = Math.max(0, raw) * (guarded ? GUARDRAIL_RISK_MULTIPLIER : 1);
      risk = Math.round(risk * 1000) / 1000;
    }

    const hallucinating = def.layer === 'AI_CONTROL' && quality < HALLUCINATION_QUALITY_FLOOR && !guarded;
    const commoditized =
      def.id === 'ai_frontier_wrapper' &&
      state.quarter >= COMMODITIZATION_QUARTER &&
      ![...anc, ...descendants(id)].some((x) => MOAT_ANCHORS.has(defOf(x).id));

    const health: NodeHealth = bottlenecked
      ? 'BOTTLENECKED'
      : hallucinating
        ? 'HALLUCINATING'
        : commoditized
          ? 'COMMODITIZED'
          : 'OPTIMAL';

    result[id] = { def, inputIds: inputs.get(id)!, bottlenecked, quality, qualityBonus: bonus(id), guarded, risk, health };
  }
  return result;
}

/** Returns nodes with healthState synced to the current topology. */
export function withHealth<T extends Pick<GameState, 'nodes' | 'edges' | 'dataReadiness' | 'quarter'>>(state: T): T {
  const analysis = analyzeGraph(state);
  return { ...state, nodes: state.nodes.map((n) => ({ ...n, healthState: analysis[n.instanceId].health })) };
}
