import { autoPlaceNode } from '../engine/board';
import type { DecisionEvent } from '../types/game';

// SRD Section 6, verbatim except where marked "change:".
export const EVENT_DECK: DecisionEvent[] = [
  {
    id: 'event_q2_shadow_ai',
    title: 'Shadow AI Outbreak',
    source: 'VP of Engineering',
    triggerQuarter: 2,
    body: 'Engineering teams are pasting proprietary code into unvetted public LLM tools to hit sprint deadlines.',
    options: [
      {
        label: 'Clamp Down & Mandate Internal Copilots',
        description: 'Deploy Internal Team Copilots node immediately. Costs $40k cash and 1 SP.',
        statDeltasText: '+$40k Spend, -1 SP, +10 Trust Score',
        // change: also places the Copilots node the description promises (the $40k/1 SP is its build cost).
        effect: (state) => ({
          cash: state.cash - 40000,
          sprintPoints: state.sprintPoints - 1,
          trustScore: Math.min(100, state.trustScore + 10),
          ...autoPlaceNode(state, 'biz_team_copilots'),
        }),
      },
      {
        label: 'Issue Policy Email & Ignore',
        description: 'Save capital, but risk security leaks.',
        statDeltasText: '-15 Trust Score',
        effect: (state) => ({ trustScore: Math.max(0, state.trustScore - 15) }),
      },
    ],
  },
  {
    id: 'event_q3_ciso_gate',
    title: 'Enterprise CISO Security Audit',
    source: 'Head of Enterprise Sales',
    triggerCondition: (state) => state.quarter === 3 && state.vertical === 'FINTECH_HEALTH',
    body: 'A $500k ARR health enterprise deal is blocked. Their CISO demands zero-data-retention guarantees.',
    options: [
      {
        label: 'Fast-Track PII Vault Infrastructure',
        description: 'Deduct $90k cash to pass the audit immediately.',
        statDeltasText: '-$90k Cash, +$120k ARR, +15 Trust Score',
        effect: (state) => ({ cash: state.cash - 90000, arr: state.arr + 120000, trustScore: Math.min(100, state.trustScore + 15) }),
      },
      {
        label: 'Concede & Walk Away',
        description: 'Refuse the compliance demand and focus on mid-market.',
        statDeltasText: 'No stat change',
        effect: () => ({}),
      },
    ],
  },
  {
    id: 'event_q4_token_cost_spike',
    title: 'Frontier API Price Spike',
    source: 'CFO Notification',
    triggerCondition: (state) => state.quarter === 4 && state.nodes.some((n) => n.nodeDefId === 'ai_frontier_wrapper'),
    body: 'Your frontier model provider increased token pricing by 40% due to GPU supply constraints.',
    options: [
      {
        label: 'Absorb the Price Increase',
        description: 'Maintain feature velocity but suffer gross margin degradation.',
        statDeltasText: '-15% Gross Margin this turn',
        effect: (state) => ({ grossMargin: state.grossMargin - 15 }),
        marginEffectQuarters: 1,
      },
      {
        label: 'Cap Rate Limits for Free Tier Users',
        description: 'Protect margins by throttling non-paying usage.',
        statDeltasText: '-$30k ARR, +5% Gross Margin',
        effect: (state) => ({ arr: Math.max(0, state.arr - 30000), grossMargin: state.grossMargin + 5 }),
      },
    ],
  },
  {
    id: 'event_q5_commoditization_shock',
    title: 'Lab Model Release: Wrapper Shock',
    source: 'TechCrunch Headline',
    triggerQuarter: 5,
    body: 'OpenAI/Google released a native agent update that clones basic wrapper features. Thin wrappers lose pricing power.',
    options: [
      {
        label: 'Pivot to Fine-Tuned Domain Models',
        description: 'Invest $100k cash emergency R&D to migrate off basic wrappers.',
        statDeltasText: '-$100k Cash, +20 Moat Score',
        effect: (state) => ({ cash: state.cash - 100000, moatScore: Math.min(100, state.moatScore + 20) }),
      },
      {
        label: 'Slash Prices to Retain Users',
        description: 'Discount pricing to survive the commoditization wave.',
        statDeltasText: '-20% ARR, -10 Moat Score',
        effect: (state) => ({ arr: Math.round(state.arr * 0.8), moatScore: Math.max(0, state.moatScore - 10) }),
      },
    ],
  },
  {
    id: 'event_q6_hallucination_scandal',
    title: 'Public Support Hallucination Incident',
    source: 'PR Crisis Team',
    triggerCondition: (state) => state.nodes.some((n) => n.nodeDefId === 'biz_support_agent' && n.hitlLevel < 40),
    body: 'Your automated support agent promised a customer a 90% discount on live Twitter/X. Screenshots went viral.',
    options: [
      {
        label: 'Honor the Discount & Apologize',
        description: 'Take the financial hit to save brand reputation.',
        statDeltasText: '-$50k Cash, +5 Trust Score',
        effect: (state) => ({ cash: state.cash - 50000, trustScore: Math.min(100, state.trustScore + 5) }),
      },
      {
        label: 'Blame AI Glitch & Refuse Discount',
        description: 'Save cash but suffer customer trust erosion.',
        statDeltasText: '-25 Trust Score, -$40k ARR',
        effect: (state) => ({ trustScore: Math.max(0, state.trustScore - 25), arr: Math.max(0, state.arr - 40000) }),
      },
    ],
  },
  {
    id: 'event_q7_data_poisoning',
    title: 'Unstructured Data Scraping Contamination',
    source: 'Lead Data Engineer',
    triggerCondition: (state) => state.quarter === 7 && state.dataReadiness < 50,
    body: 'Bad data ingested from web scraping polluted vector databases, causing degraded query quality.',
    options: [
      {
        label: 'Purge & Re-Index Data Lake',
        description: 'Spend 3 Sprint Points cleaning up vector indices.',
        statDeltasText: '-3 SP, +20 Data Readiness',
        effect: (state) => ({ sprintPoints: state.sprintPoints - 3, dataReadiness: Math.min(100, state.dataReadiness + 20) }),
      },
      {
        label: 'Patch Over It with Hardcoded Rules',
        description: 'Quick fix that leaves core debt unresolved.',
        statDeltasText: '-5 Data Readiness, -10 Moat Score',
        effect: (state) => ({ dataReadiness: Math.max(0, state.dataReadiness - 5), moatScore: Math.max(0, state.moatScore - 10) }),
      },
    ],
  },
  {
    id: 'event_q8_eu_ai_act',
    title: 'Regulatory Audit Mandate',
    source: 'Legal Counsel',
    triggerQuarter: 8,
    body: 'New AI governance laws require full lineage tracking for all customer-facing automated decisions.',
    options: [
      {
        label: 'Deploy Guardrails & Audit Logging',
        description: 'Spend $75k cash on compliance tooling.',
        statDeltasText: '-$75k Cash, +25 Trust Score',
        effect: (state) => ({ cash: state.cash - 75000, trustScore: Math.min(100, state.trustScore + 25) }),
      },
      {
        label: 'Lobby for Exemption & Delay',
        description: 'Risk severe regulatory fines if caught next quarter.',
        statDeltasText: '-15 Trust Score, +$50k Short-term Cash',
        effect: (state) => ({
          trustScore: Math.max(0, state.trustScore - 15),
          cash: state.cash + 50000,
          resolvedEvents: [...state.resolvedEvents, LOBBIED_MARKER], // arms the Q9 fine below
        }),
      },
    ],
  },
  {
    // change: the SRD lists 11 of its "12 events"; this is the follow-up its Lobby option promises.
    id: 'event_q9_regulatory_fine',
    title: 'Regulators Caught Up',
    source: 'Federal AI Office',
    triggerCondition: (state) => state.quarter === 9 && state.resolvedEvents.includes(LOBBIED_MARKER),
    body: 'Your exemption lobbying failed. Investigators found customer-facing automated decisions without lineage tracking.',
    options: [
      {
        label: 'Pay the Fine & Remediate',
        description: 'Settle quickly and retrofit audit logging.',
        statDeltasText: '-$150k Cash, +5 Trust Score',
        effect: (state) => ({ cash: state.cash - 150000, trustScore: Math.min(100, state.trustScore + 5) }),
      },
      {
        label: 'Contest It in Court',
        description: 'Cheaper now, but the headlines follow you to the IPO.',
        statDeltasText: '-$40k Cash, -20 Trust Score',
        effect: (state) => ({ cash: state.cash - 40000, trustScore: Math.max(0, state.trustScore - 20) }),
      },
    ],
  },
  {
    id: 'event_q9_distressed_competitor',
    title: 'Acquire Distressed Legacy Competitor',
    source: 'Investment Bank Pitch',
    triggerQuarter: 9,
    body: 'A traditional non-AI competitor is selling off their customer base for scrap value.',
    options: [
      {
        label: 'Acquire Customer List ($200k)',
        description: 'Gain instant ARR, but inherit messy legacy data.',
        statDeltasText: '-$200k Cash, +$250k ARR, -15 Data Readiness',
        effect: (state) => ({ cash: state.cash - 200000, arr: state.arr + 250000, dataReadiness: Math.max(0, state.dataReadiness - 15) }),
      },
      {
        label: 'Pass on the Deal',
        description: 'Maintain clean data foundations and focus on organic growth.',
        statDeltasText: 'No stat change',
        effect: () => ({}),
      },
    ],
  },
  {
    id: 'event_q10_open_source_breakthrough',
    title: 'Open Source Model Breakthrough',
    source: 'HuggingFace Trending',
    triggerQuarter: 10,
    body: 'An open-source model matches proprietary lab performance at 1/10th the inference cost.',
    options: [
      {
        label: 'Migrate Infrastructure to Open Source',
        description: 'Spend 4 SP converting pipelines to open-source models.',
        statDeltasText: '-4 SP, +25% Gross Margin permanently',
        effect: (state) => ({ sprintPoints: state.sprintPoints - 4, grossMargin: Math.min(100, state.grossMargin + 25) }),
      },
      {
        label: 'Stay with Proprietary API Vendors',
        description: 'Keep existing vendor lock-in to avoid engineering churn.',
        statDeltasText: 'No stat change',
        effect: () => ({}),
      },
    ],
  },
  {
    id: 'event_q11_key_talent_poached',
    title: 'Lead AI Engineer Poached',
    source: 'HR Alert',
    triggerQuarter: 11,
    body: 'A Tech Giant offered your Head of AI 3x salary compensation to join their lab.',
    options: [
      {
        label: 'Counter Offer with Retention Bonus',
        description: 'Match compensation to keep core institutional knowledge.',
        statDeltasText: '-$80k Cash, +5 Moat Score',
        effect: (state) => ({ cash: state.cash - 80000, moatScore: Math.min(100, state.moatScore + 5) }),
      },
      {
        label: 'Let Them Leave & Promote Internally',
        description: 'Save capital, but suffer temporary velocity loss.',
        statDeltasText: '-2 Sprint Points next quarter',
        effect: (state) => ({ sprintPoints: Math.max(1, state.sprintPoints - 2) }),
      },
    ],
  },
  {
    id: 'event_q12_ipo_roadshow',
    title: 'Final Board & Banker Review',
    source: 'Wall Street Underwriters',
    triggerQuarter: 12,
    body: 'Bankers are preparing the S-1 filing for your public listing. They demand a final strategic focus.',
    options: [
      {
        label: 'Maximize Short-Term Growth Narrative',
        description: 'Push GTM metrics hard for top-line valuation.',
        statDeltasText: '+$150k ARR, -10 Trust Score',
        effect: (state) => ({ arr: state.arr + 150000, trustScore: Math.max(0, state.trustScore - 10) }),
      },
      {
        label: 'Highlight Long-Term Moat & Governance',
        description: 'Present a bulletproof enterprise architecture to institutional investors.',
        statDeltasText: '+15 Moat Score, +15 Trust Score',
        effect: (state) => ({ moatScore: Math.min(100, state.moatScore + 15), trustScore: Math.min(100, state.trustScore + 15) }),
      },
    ],
  },
];

/** Not an event: recorded in resolvedEvents when the player lobbies in Q8, so the Q9 fine can follow. */
export const LOBBIED_MARKER = 'choice_q8_lobbied';

export const EVENT_BY_ID: Record<string, DecisionEvent> = Object.fromEntries(EVENT_DECK.map((e) => [e.id, e]));
