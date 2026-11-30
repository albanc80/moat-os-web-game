import { useReactFlow } from '@xyflow/react';
import { Lock, Plus } from 'lucide-react';
import { NODE_CATALOG } from '../data/nodeCatalog';
import { IMPACT_RATE, TOKEN_COST_SCALE } from '../engine/config';
import { canPlace } from '../engine/game';
import { useGameStore } from '../store/gameStore';
import type { NodeDefinition, NodeLayer } from '../types/game';
import { LAYER_STYLE, money } from './format';
import { iso, settleOnSlots, TILE, zoneSlot } from './visuals';

export const DRAG_MIME = 'application/x-moat-node';

const LAYERS: NodeLayer[] = ['DATA', 'AI_CONTROL', 'BUSINESS_PRODUCT'];

function impactText(def: NodeDefinition): string {
  const b = def.baseImpact;
  const parts: string[] = [];
  const per = (v: number, label: string) => v && parts.push(`${v > 0 ? '+' : ''}${Math.round(v * IMPACT_RATE * 10) / 10} ${label}/q`);
  per(b.dataReadinessDelta, 'Data');
  per(b.trustScoreDelta, 'Trust');
  per(b.moatScoreDelta, 'Moat');
  if (b.arrGrowthMultiplier > 1) parts.push(`${b.arrGrowthMultiplier.toFixed(2)}× growth`);
  if (b.sprintBonus) parts.push(`+${b.sprintBonus} max SP`);
  return parts.join(' · ') || 'No direct stat impact';
}

function CatalogItem({ def }: { def: NodeDefinition }) {
  const game = useGameStore((s) => s.game)!;
  const addNode = useGameStore((s) => s.addNode);
  const { setCenter, getZoom } = useReactFlow();
  const check = canPlace(game, def.id);
  const locked = def.unlockQuarter > game.quarter;
  const style = LAYER_STYLE[def.layer];

  // Build into the station's own room on the office floor, then pan to it.
  const addAtCenter = () => {
    const position = zoneSlot(def.layer, settleOnSlots(game.nodes));
    const centre = iso({ x: position.x + TILE / 2, y: position.y + TILE / 2 });
    addNode(def.id, position);
    void setCenter(centre.x, centre.y, { zoom: getZoom(), duration: 400 });
  };

  return (
    <li
      draggable={check.ok}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_MIME, def.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`rounded-md border border-slate-800 bg-slate-900/70 p-2 ${check.ok ? 'cursor-grab hover:border-slate-600' : 'opacity-60'}`}
      title={def.description}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={`truncate text-sm font-medium ${style.text}`}>{def.name}</div>
          <div className="num text-[11px] text-slate-400">
            {money(def.capitalCost)} · {def.sprintCost} SP · {money(def.quarterlyOpEx)}/q
            {def.tokenCostPerUnit > 0 && ` · $${(def.tokenCostPerUnit * TOKEN_COST_SCALE).toFixed(1)}/unit`}
          </div>
        </div>
        <button
          type="button"
          onClick={addAtCenter}
          disabled={!check.ok}
          aria-label={`Build ${def.name}`}
          title={check.ok ? `Build ${def.name}` : check.reason}
          className="shrink-0 rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed"
        >
          {locked ? <Lock size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
        </button>
      </div>
      <div className="mt-1 text-[11px] text-slate-400">{impactText(def)}</div>
      <div className="mt-0.5 text-[11px] text-slate-500">
        Needs: {def.requiredInputLayer === 'NONE' ? 'nothing' : LAYER_STYLE[def.requiredInputLayer].label} · In {def.maxInputs} / Out{' '}
        {def.layer === 'BUSINESS_PRODUCT' ? 0 : def.maxOutputs}
        {def.hitlConfigurable && ' · HITL'}
        {locked && <span className="text-amber-300"> · Unlocks Q{def.unlockQuarter}</span>}
      </div>
    </li>
  );
}

export default function LeftDock() {
  return (
    <aside className="panel flex w-72 shrink-0 flex-col overflow-y-auto p-3" aria-label="Architecture dock">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-widest text-slate-400">Architecture Dock</h2>
      <p className="mb-3 text-[11px] text-slate-500">Drag onto the canvas or press +. Wire outputs (right) to inputs (left).</p>
      {LAYERS.map((layer) => (
        <details key={layer} open className="mb-3">
          <summary className={`cursor-pointer select-none text-sm font-semibold ${LAYER_STYLE[layer].text}`}>{LAYER_STYLE[layer].label}</summary>
          <ul className="mt-2 space-y-2">
            {NODE_CATALOG.filter((d) => d.layer === layer).map((def) => (
              <CatalogItem key={def.id} def={def} />
            ))}
          </ul>
        </details>
      ))}
    </aside>
  );
}
