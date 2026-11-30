// End-of-run debrief: what the player did right and what to try differently next run.
// Lessons point at the cause and the lever, never at a build order, so the next run is still the player's to solve.
// Every lesson quotes this run's own quarters and numbers, and lessons the last run already showed step aside for
// ones the player has not seen yet, so consecutive runs teach different things.
import { getNodeDef } from '../data/nodeCatalog';
import type { GameState, QuarterReport } from '../types/game';
import { COMMODITIZATION_QUARTER, DELETE_REFUND_RATE, INCIDENT_RISK_THRESHOLD, TOTAL_QUARTERS, VERTICALS, type VerticalPreset } from './config';
import { LAYER_LABEL } from './graph';
import { A_GRADE_SCORE, goalsFor } from './guidance';
import { computeScorecard } from './scorecard';
import { STARTER_IDS } from './game';

export interface Debrief {
  /** Things that worked, strongest first. Never empty, so every run ends with something to keep. */
  strengths: string[];
  /** What to try differently, most important first. Empty only for a run that met every goal. */
  lessons: string[];
  /** Stable kind of each shown lesson, saved with the run so the next run can lead with lessons not seen yet. */
  lessonKeys: string[];
}

interface Lesson {
  key: string;
  text: string;
}

const MAX_ITEMS = 4;
/** Lessons that explain why this run ended: they lead even when the last run ended the same way. */
const PINNED = new Set(['cash-build', 'cash-bill', 'cash-inbox']);
const money = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}k`);
const names = (ids: string[]) => [...new Set(ids.map((id) => getNodeDef(id).name))].join(', ');
const quarters = (qs: number[]) => qs.map((q) => `Q${q}`).join(', ');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type Target = VerticalPreset['targets'][number];

/** Concept-level hint per target metric: names the lever, not the station. */
const TARGET_LESSON: Record<Target['metric'], string> = {
  arr: 'ARR compounds, so revenue products that start earning early matter more than late ones, and incidents stall the station that causes them.',
  grossMargin: 'Margin is lost to inference: every unit of revenue triggers AI calls, so the lever is what each call costs.',
  trustScore: 'Trust falls with incidents, some Inbox choices and stations that cut corners, and rises with stations that make AI output safer.',
  moatScore: 'Moat comes from what competitors cannot buy off the shelf: proprietary data and models that learn from it.',
  dataReadiness: 'Raw data is messy; refining and storing it is an investment of its own, and the rest of the board runs better on it.',
  incidents: `Incidents fire when a station's risk crosses ${INCIDENT_RISK_THRESHOLD}; the floor and the Inbox warn you before you press Simulate.`,
};

/**
 * @param shownLastRun lesson keys the previous run's debrief showed; those lessons rank after fresh ones.
 */
export function debriefFor(state: GameState, shownLastRun: readonly string[] = []): Debrief {
  const v = VERTICALS[state.vertical];
  const card = computeScorecard(state);
  const bankrupt = state.gameOverReason === 'BANKRUPTCY';
  const strengths: string[] = [];
  const lessons: Lesson[] = [];
  const add = (key: string, text: string) => lessons.push({ key, text });

  const incidentQuarters = state.history.filter((h) => h.incidents.length).map((h) => h.quarter);
  const startArr = state.history[0]?.arr ?? state.arr;
  const eventBankrupt = bankrupt && state.lastReport?.quarter !== state.quarter;
  const played = Math.max(0, state.history.length - 1 - (eventBankrupt ? 1 : 0));
  const built = state.nodes.filter((n) => !STARTER_IDS.has(n.instanceId));
  const goals = goalsFor(state);
  const targetGoals = v.targets.map((t) => ({ t, goal: goals.find((g) => g.label === t.label)! }));

  // ---- What went wrong ----
  const cashStory = bankrupt ? bankruptcyLessons(state) : { causes: [], trend: [] };
  lessons.push(...cashStory.causes);

  if (card.incidents > 0) {
    const factor = v.incidentTrustFactor === 1 ? '' : ` In ${v.name} each one costs ${v.incidentTrustFactor}x the trust.`;
    add('incidents', `${plural(card.incidents, 'incident')} (${quarters(incidentQuarters)}).${factor} ${TARGET_LESSON.incidents}`);
  }
  lessons.push(...cashStory.trend);

  if (!bankrupt) {
    for (const { t, goal } of targetGoals) {
      if (goal.done || t.metric === 'incidents') continue; // incidents already covered above
      add(`missed-${t.metric}`, `Missed "${t.label}" (finished at ${goal.progress}). ${TARGET_LESSON[t.metric]}`);
    }
  }

  const commoditized = state.nodes.filter((n) => n.healthState === 'COMMODITIZED').map((n) => n.nodeDefId);
  if (commoditized.length) {
    const after = state.quarter - COMMODITIZATION_QUARTER;
    const stayed = after > 0 ? ` and ran that way for ${plural(after, 'more quarter')}` : '';
    add('commoditized', `${names(commoditized)} lost ${commoditized.length > 1 ? 'their' : 'its'} edge when lab models caught up in Q${COMMODITIZATION_QUARTER}${stayed}. A station with nothing proprietary behind it grows at a fraction of its speed.`);
  }

  const starved = state.nodes.filter((n) => n.healthState === 'BOTTLENECKED').map((n) => n.nodeDefId);
  if (starved.length) {
    add('starved', `${names(starved)} ran starved of input at the end of Q${state.quarter}. A station only works at full capacity when the right layer feeds into it.`);
  }

  const layers = new Set(state.nodes.map((n) => getNodeDef(n.nodeDefId).layer));
  const empty = (['DATA', 'AI_CONTROL', 'BUSINESS_PRODUCT'] as const).filter((l) => !layers.has(l));
  if (empty.length) {
    add('empty-layer', `Your board had no ${empty.map((l) => LAYER_LABEL[l]).join(' or ')} station. Investors mark down an unbalanced org.`);
  }

  if (!bankrupt && built.length <= 1) {
    add('no-build', `You built ${built.length === 0 ? 'nothing' : 'one station'} beyond the starter board. Surviving is not the same as building value: investors pay for growth and moat.`);
  }

  if (!bankrupt && card.composite < A_GRADE_SCORE && !empty.length) { // an empty layer already explains a weak org
    // Pillar with the most composite points left to win: headroom times its weight in the grade (scorecard.ts).
    const pillars = [
      ['Capital Efficiency', card.capital, 0.3, 'margin and the cash you keep'],
      ['Moat Durability', card.moat, 0.3, 'moat and data readiness'],
      ['Governance Resilience', card.governance, 0.2, 'trust, minus a penalty per incident'],
      ['Org Alignment', card.org, 0.2, 'how evenly your stations cover the three layers'],
    ] as const;
    const room = (p: (typeof pillars)[number]) => (100 - p[1]) * p[2];
    const [label, value, weight, drivers] = pillars.reduce((a, b) => (room(b) > room(a) ? b : a));
    add('pillar', `${label} left the most grade points on the table (${value.toFixed(0)}/100, worth ${weight * 100}% of the grade). It is driven by ${drivers}.`);
  }

  const finalReport = !bankrupt && state.lastReport?.quarter === state.quarter ? state.lastReport : null;
  if (finalReport && finalReport.totalSpend > 0) {
    const [label, amount, hint] = biggestBill(finalReport);
    const share = amount / finalReport.totalSpend;
    if (share >= 0.4) add('cost-mix', `${label} were ${Math.round(share * 100)}% of your Q${state.quarter} spend (${money(amount)} of ${money(finalReport.totalSpend)}). ${hint}`);
  }

  const firstBuild = firstBuildQuarter(state);
  if (!bankrupt && firstBuild !== null && firstBuild >= 4) {
    add('late-start', `Your first new station went up in Q${firstBuild} of ${TOTAL_QUARTERS}. Value added early keeps paying back every quarter after; value added late barely gets the chance.`);
  }

  const trustHit = biggestTrustDrop(state);
  if (trustHit && trustHit.drop >= 10) {
    const n = state.history.find((h) => h.quarter === trustHit.quarter)?.incidents.length ?? 0;
    const why = n ? `with ${plural(n, 'incident')} that quarter` : 'with no incident that quarter, so the cause was an Inbox choice or a station that cuts corners';
    add('trust-hit', `Trust took its biggest hit in Q${trustHit.quarter}: down ${Math.round(trustHit.drop)} points, ${why}.`);
  }

  const playedQuarters = state.history.filter((h) => h.quarter >= 1); // history[0] is the Q0 baseline, not a played quarter
  const peak = playedQuarters.reduce((a, h) => (h.grossMargin > a.grossMargin ? h : a), playedQuarters[0]);
  if (peak && peak.grossMargin - state.grossMargin >= 10 && peak.quarter < state.quarter && !lessons.some((l) => l.key === 'missed-grossMargin')) {
    add('margin-slide', `Gross margin peaked at ${peak.grossMargin.toFixed(0)}% in Q${peak.quarter} and ended at ${state.grossMargin.toFixed(0)}%. ${TARGET_LESSON.grossMargin}`);
  }

  // ---- What went right ----
  if (!bankrupt) strengths.push(`You survived all ${TOTAL_QUARTERS} quarters and reached the IPO with ${/^A/.test(card.grade) ? 'an' : 'a'} ${card.grade}.`);
  if (!bankrupt) {
    for (const { goal } of targetGoals) if (goal.done) strengths.push(`Hit the ${v.name} target "${goal.label}".`);
  }
  const incidentTargetHit = targetGoals.some(({ t, goal }) => t.metric === 'incidents' && goal.done);
  if (card.incidents === 0 && played >= 2 && !incidentTargetHit) strengths.push(`Zero incidents in ${played} quarters: your AI never went off the rails.`);
  if (state.arr >= startArr * 2) strengths.push(`Grew ARR ${(state.arr / startArr).toFixed(1)}x, from ${money(startArr)} to ${money(state.arr)}.`);
  if (state.dataReadiness >= 70) strengths.push(`Built a solid data foundation (Data Readiness ${Math.round(state.dataReadiness)}).`);
  if (state.moatScore >= 50) strengths.push(`Built a defensible moat (Moat ${Math.round(state.moatScore)}).`);
  if (state.grossMargin >= 75) strengths.push(`Kept inference costs in check (${state.grossMargin.toFixed(0)}% gross margin).`);
  const productsAfterWave = state.quarter >= COMMODITIZATION_QUARTER && state.nodes.some((n) => getNodeDef(n.nodeDefId).layer === 'BUSINESS_PRODUCT');
  if (productsAfterWave && !commoditized.length) strengths.push(`Your products held their edge through the Q${COMMODITIZATION_QUARTER} commoditization wave.`);
  if (bankrupt && strengths.length === 0) {
    strengths.push(played
      ? `You kept the company alive for ${played} quarter${played > 1 ? 's' : ''}, and every quarter showed you more of the economics.`
      : 'Short runs are cheap lessons: you now know how fast cash can go.');
  }

  const seen = new Set(shownLastRun);
  const shown = rank(lessons, seen).slice(0, MAX_ITEMS);
  return {
    strengths: dedupe(strengths).slice(0, MAX_ITEMS),
    // A lesson that still makes the cut after showing last run says so: the same mistake twice is a lesson of its own.
    lessons: shown.map((l) => (seen.has(l.key) ? `Again this run: ${l.text}` : l.text)),
    lessonKeys: shown.map((l) => l.key),
  };
}

/** Pinned and unseen lessons first, in priority order; lessons the last run showed go to the back. Drops duplicate texts. */
function rank(lessons: Lesson[], seen: Set<string>): Lesson[] {
  const unique = lessons.filter((l, i) => lessons.findIndex((o) => o.text === l.text) === i);
  const repeat = (l: Lesson) => seen.has(l.key) && !PINNED.has(l.key);
  return [...unique.filter((l) => !repeat(l)), ...unique.filter(repeat)];
}

/** Quarter in which the first station beyond the starter board was placed, or null if none was. */
function firstBuildQuarter(state: GameState): number | null {
  const hasBuild = (nodes: GameState['nodes']) => nodes.some((n) => !STARTER_IDS.has(n.instanceId));
  // Timeline entries are start-of-quarter boards, so a station first seen at the start of Qn was placed in Q(n-1).
  const seen = state.timeline.find((t) => hasBuild(t.nodes));
  if (seen) return Math.max(1, seen.quarter - 1);
  return hasBuild(state.nodes) ? state.quarter : null;
}

/** Largest quarter-on-quarter fall in trust, with the quarter it fell in. */
function biggestTrustDrop(state: GameState): { quarter: number; drop: number } | null {
  let best: { quarter: number; drop: number } | null = null;
  for (let i = 1; i < state.history.length; i++) {
    const drop = state.history[i - 1].trustScore - state.history[i].trustScore;
    if (drop > 0 && (!best || drop > best.drop)) best = { quarter: state.history[i].quarter, drop };
  }
  return best;
}

/** Why the cash ran out: an Inbox choice, a build spree, or the quarter's biggest bill. */
function bankruptcyLessons(state: GameState): { causes: Lesson[]; trend: Lesson[] } {
  const out: Lesson[] = [];
  const report = state.lastReport?.quarter === state.quarter ? state.lastReport : null;
  if (!report) {
    return { causes: [{ key: 'cash-inbox', text: `An Inbox decision in Q${state.quarter} cost more cash than you had left. Weigh each option's cash impact against your runway before choosing.` }], trend: [] };
  }

  const start = [...state.timeline].reverse().find((t) => t.quarter === state.quarter);
  if (start) {
    const before = new Set(start.nodes.map((n) => n.instanceId));
    const after = new Set(state.nodes.map((n) => n.instanceId));
    const bought = state.nodes.filter((n) => !before.has(n.instanceId)).reduce((sum, n) => sum + getNodeDef(n.nodeDefId).capitalCost, 0);
    const refunded = start.nodes.filter((n) => !after.has(n.instanceId)).reduce((sum, n) => sum + Math.round(getNodeDef(n.nodeDefId).capitalCost * DELETE_REFUND_RATE), 0);
    const spent = bought - refunded;
    if (spent > 0 && spent >= start.cash * 0.4) {
      out.push({ key: 'cash-build', text: `You spent ${money(spent)} on new stations in Q${state.quarter}, the quarter the money ran out. A station pays back over several quarters; check the projected cash ("proj.") under Cash in the HUD before you build.` });
    }
  }

  const [label, amount, hint] = biggestBill(report);
  out.push({ key: 'cash-bill', text: `${label} were your biggest bill in Q${state.quarter}: ${money(amount)} of ${money(report.totalSpend)} spent, against ${money(report.revenue)} revenue. ${hint}` });

  let falling = 0;
  for (let i = state.history.length - 1; i > 0 && state.history[i].cash < state.history[i - 1].cash; i--) falling++;
  const trend = falling >= 3 ? [{ key: 'cash-trend', text: `Cash fell ${falling} quarters in a row before it ran out. A falling cash line is the early warning; act on it while you still have runway.` }] : [];
  return { causes: out, trend };
}

/** The quarter's largest cost line, with the lever that shrinks it. */
function biggestBill(report: QuarterReport) {
  const bills = [
    ['Inference (token) costs', report.cogsInference, 'They grow with revenue, so look for ways to make each AI call cheaper.'],
    ['Station running costs', report.opexFixed, 'Every station has a quarterly bill; make sure each one earns its keep.'],
    ['Human review (HITL) payroll', report.opexHitl, 'High HITL buys safety but costs salaries; other ways of lowering risk let you review less.'],
  ] as const;
  return bills.reduce((a, b) => (b[1] > a[1] ? b : a));
}

const dedupe = (xs: string[]) => [...new Set(xs)];
