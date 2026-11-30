import { getNodeDef } from '../data/nodeCatalog';
import type { CanvasEdge, CanvasNode, GameState } from '../types/game';
import { DEFAULT_HITL } from './config';
import { canConnect } from './graph';

export function nextInstanceId(nodes: CanvasNode[], defId: string): string {
  let i = 1;
  while (nodes.some((n) => n.instanceId === `${defId}_${i}`)) i++;
  return `${defId}_${i}`;
}

export function makeEdge(sourceInstanceId: string, targetInstanceId: string): CanvasEdge {
  return { id: `e_${sourceInstanceId}__${targetInstanceId}`, sourceInstanceId, targetInstanceId, animated: true };
}

export function makeNode(nodes: CanvasNode[], defId: string, position: { x: number; y: number }): CanvasNode {
  getNodeDef(defId); // throws on unknown ids
  return { instanceId: nextInstanceId(nodes, defId), nodeDefId: defId, position, hitlLevel: DEFAULT_HITL, healthState: 'OPTIMAL' };
}

/**
 * Places a node without charging for it and wires it to the first node that can
 * legally feed it. Used by events that "deploy X immediately" (cost is in the event).
 */
export function autoPlaceNode(state: Pick<GameState, 'nodes' | 'edges'>, defId: string): Pick<GameState, 'nodes' | 'edges'> {
  const draft = makeNode(state.nodes, defId, { x: 0, y: 0 });
  const withDraft = [...state.nodes, draft];
  const required = getNodeDef(defId).requiredInputLayer;
  const legal = state.nodes.filter((n) => canConnect(withDraft, state.edges, n.instanceId, draft.instanceId).ok);
  // Prefer a source that satisfies the dependency so the new node is not bottlenecked.
  const source = legal.find((n) => getNodeDef(n.nodeDefId).layer === required) ?? legal[0];
  draft.position = source
    ? { x: source.position.x + 320, y: source.position.y + 160 }
    : { x: 100 + state.nodes.length * 40, y: 420 };
  return {
    nodes: withDraft,
    edges: source ? [...state.edges, makeEdge(source.instanceId, draft.instanceId)] : state.edges,
  };
}
