import { getNodeDef } from '../data/nodeCatalog';
import type { GameState, VerticalId } from '../types/game';
import { valuationOf } from './simulate';

export type Grade = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface Scorecard {
  vertical: VerticalId;
  quarter: number;
  outcome: 'BANKRUPTCY' | 'IPO_EXIT';
  capital: number;
  moat: number;
  governance: number;
  org: number;
  composite: number;
  grade: Grade;
  title: string;
  incidents: number;
  arr: number;
  cash: number;
  valuation: number;
}

const clampScore = (v: number) => Math.min(100, Math.max(0, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

const GRADES: [min: number, grade: Grade, title: string][] = [
  [90, 'A+', 'Tier-1 Tech Unicorn (Decacorn IPO)'],
  [80, 'A', 'High-Margin Market Leader IPO'],
  [70, 'B', 'Solid Mid-Cap Tech Enterprise'],
  [55, 'C', 'Modest Private Equity Buyout'],
  [40, 'D', 'Distressed Asset Fire Sale'],
];

export function gradeFor(composite: number, bankrupt: boolean): { grade: Grade; title: string } {
  const hit = bankrupt ? undefined : GRADES.find(([min]) => composite >= min);
  return hit ? { grade: hit[1], title: hit[2] } : { grade: 'F', title: 'Token Burn Liquidation / Bankrupt' };
}

/** SRD Section 7. */
export function computeScorecard(state: GameState): Scorecard {
  const incidents = state.history.reduce((n, h) => n + h.incidents.length, 0);
  const capital = clampScore(state.grossMargin * 0.6 + state.cash / 30_000);
  const moat = clampScore(state.moatScore * 0.7 + state.dataReadiness * 0.3);
  const governance = clampScore(state.trustScore - incidents * 12);
  const counts = { DATA: 0, AI_CONTROL: 0, BUSINESS_PRODUCT: 0 };
  for (const n of state.nodes) counts[getNodeDef(n.nodeDefId).layer]++;
  const minLayer = Math.min(counts.DATA, counts.AI_CONTROL, counts.BUSINESS_PRODUCT);
  const org = minLayer === 0 ? 20 : Math.min(100, 50 + 10 * minLayer);
  const composite = r1(capital * 0.3 + moat * 0.3 + governance * 0.2 + org * 0.2);
  const bankrupt = state.gameOverReason === 'BANKRUPTCY';
  return {
    vertical: state.vertical,
    quarter: state.quarter,
    outcome: bankrupt ? 'BANKRUPTCY' : 'IPO_EXIT',
    capital: r1(capital),
    moat: r1(moat),
    governance: r1(governance),
    org,
    composite,
    ...gradeFor(composite, bankrupt),
    incidents,
    arr: state.arr,
    cash: state.cash,
    valuation: valuationOf(state.arr, state.moatScore, state.grossMargin, state.trustScore),
  };
}
