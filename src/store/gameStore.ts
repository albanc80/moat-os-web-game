import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { EVENT_BY_ID } from '../data/eventDeck';
import { NODE_BY_ID } from '../data/nodeCatalog';
import { debriefFor } from '../engine/debrief';
import * as engine from '../engine/game';
import { computeScorecard, type Scorecard } from '../engine/scorecard';
import type { GameState, VerticalId } from '../types/game';

export interface SavedScorecard extends Scorecard {
  finishedAt: string; // ISO timestamp
  seed?: number; // identifies the run; absent on cards saved before this field existed
  lessonKeys?: string[]; // which debrief lessons the run showed; absent on older cards
}

/** Lesson keys the most recent other run showed, read defensively because they come from localStorage. */
export function previousLessonKeys(cards: SavedScorecard[], seed: number): string[] {
  const keys = cards.find((c) => c.seed !== seed)?.lessonKeys;
  return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string') : [];
}

interface GameStore {
  game: GameState | null;
  scorecards: SavedScorecard[];
  toast: string | null;
  /** Board states before the latest edits this quarter (oldest first), and edits undone since. Not persisted. */
  past: GameState[];
  future: GameState[];
  undo: () => void;
  redo: () => void;
  startGame: (vertical: VerticalId) => void;
  quitGame: () => void;
  addNode: (defId: string, position: { x: number; y: number }) => void;
  removeNode: (instanceId: string) => void;
  addEdge: (sourceId: string, targetId: string) => void;
  removeEdge: (edgeId: string) => void;
  setHitl: (instanceId: string, level: number) => void;
  moveNode: (instanceId: string, position: { x: number; y: number }) => void;
  resolveEvent: (optionIndex: 0 | 1) => void;
  simulateQuarter: () => void;
  nextQuarter: () => void;
  rewindToQuarter: (quarter: number) => void;
  dismissToast: () => void;
}

const SIMULATION_ANIMATION_MS = 1500; // visual simulate pulse (spec: 1.5 s)
const MAX_SAVED_SCORECARDS = 20;
export const MAX_UNDO = 5;
/** Repeated edits of the same kind this close together (a HITL slider drag, a multi-station drop) undo as one. */
const COALESCE_MS = 600;
const NO_HISTORY = { past: [] as GameState[], future: [] as GameState[] };

/** localStorage that never throws (private mode, quota, blocked storage). */
const safeStorage: StateStorage = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable: play continues unsaved */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

type PersistedGame = Omit<GameState, 'activeEvents'> & { activeEventIds: string[] };
type Persisted = { game: PersistedGame | null; scorecards: SavedScorecard[] };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ARRAY_FIELDS = ['nodes', 'edges', 'history', 'resolvedEvents', 'marginModifiers', 'timeline', 'activeEventIds'] as const;
const NUMBER_FIELDS = ['quarter', 'cash', 'arr', 'grossMargin', 'sprintPoints', 'maxSprintPoints', 'dataReadiness', 'trustScore', 'moatScore', 'seed'] as const;

const isScorecard = (c: unknown): c is SavedScorecard => {
  const s = c as Partial<SavedScorecard> | null;
  return !!s && typeof s.grade === 'string' && typeof s.title === 'string' && typeof s.finishedAt === 'string' &&
    [s.composite, s.capital, s.moat, s.governance, s.org, s.arr, s.valuation].every(isNum);
};

/** Rehydrates a saved game; returns null if it is malformed or references unknown content (e.g. after a catalog change). */
function revive(saved: PersistedGame | null): GameState | null {
  if (!saved || typeof saved !== 'object') return null;
  if (!ARRAY_FIELDS.every((k) => Array.isArray(saved[k])) || !NUMBER_FIELDS.every((k) => isNum(saved[k]))) return null;
  const { activeEventIds, ...rest } = saved;
  const events = (activeEventIds ?? []).map((id) => EVENT_BY_ID[id]);
  if (events.some((e) => !e) || rest.nodes.some((n) => !NODE_BY_ID[n.nodeDefId])) return null;
  // A refresh mid-animation lands back in the Architect phase; the quarter has not run yet.
  return { ...rest, activeEvents: events, phase: rest.phase === 'SIMULATING' ? 'ARCHITECT' : rest.phase };
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => {
      /** Applies an engine outcome; surfaces rule violations as a toast. Records the scorecard on game over. */
      const apply = (outcome: engine.Outcome) => {
        if (!outcome.ok) return set({ toast: outcome.reason });
        const before = get().game;
        const next = outcome.state;
        if (next.phase === 'GAME_OVER' && before?.phase !== 'GAME_OVER') {
          const { lessonKeys } = debriefFor(next, previousLessonKeys(get().scorecards, next.seed));
          const card: SavedScorecard = { ...computeScorecard(next), finishedAt: new Date().toISOString(), seed: next.seed, lessonKeys };
          // A run replayed after a rewind replaces its earlier ending instead of adding a second card.
          const others = get().scorecards.filter((c) => c.seed !== next.seed);
          set({ game: next, scorecards: [card, ...others].slice(0, MAX_SAVED_SCORECARDS) });
        } else {
          set({ game: next });
        }
      };
      /** A board edit in the Architect phase: applied like any outcome, and undoable. */
      let lastEdit: { key: string; at: number } | null = null;
      /** `key` names edits that merge when repeated quickly (a slider drag, a multi-station drop); null never merges. */
      const edit = (key: string | null, fn: (g: GameState) => engine.Outcome) => {
        const g = get().game;
        if (!g) return;
        const outcome = fn(g);
        if (!outcome.ok) return set({ toast: outcome.reason });
        if (outcome.state === g) return;
        const now = Date.now();
        const merge = key !== null && lastEdit?.key === key && now - lastEdit.at < COALESCE_MS && get().past.length > 0;
        lastEdit = key === null ? null : { key, at: now };
        set((s) => ({ game: outcome.state, past: merge ? s.past : [...s.past, g].slice(-MAX_UNDO), future: [] }));
      };
      /** Any step that is not a board edit (a new quarter, an event, a rewind) starts a fresh history. */
      const fresh = <T extends object>(patch: T) => {
        lastEdit = null;
        return { ...patch, ...NO_HISTORY };
      };
      /** A game step (not a board edit): applied like any outcome; success clears the undo history, a rejection leaves it. */
      const step = (fn: (g: GameState) => engine.Outcome) => {
        const g = get().game;
        if (!g) return;
        const outcome = fn(g);
        if (outcome.ok) set(fresh({}));
        apply(outcome);
      };

      return {
        game: null,
        scorecards: [],
        toast: null,
        ...NO_HISTORY,
        undo: () => {
          const { game: g, past } = get();
          if (!g || g.phase !== 'ARCHITECT' || !past.length) return;
          lastEdit = null;
          set((s) => ({ game: past[past.length - 1], past: past.slice(0, -1), future: [g, ...s.future] }));
        },
        redo: () => {
          const { game: g, future } = get();
          if (!g || g.phase !== 'ARCHITECT' || !future.length) return;
          lastEdit = null;
          set((s) => ({ game: future[0], past: [...s.past, g].slice(-MAX_UNDO), future: future.slice(1) }));
        },
        startGame: (vertical) => set(fresh({ game: engine.newGame(vertical, Math.floor(Math.random() * 2 ** 31)), toast: null })),
        quitGame: () => set(fresh({ game: null })),
        addNode: (defId, position) => edit(null, (g) => engine.placeNode(g, defId, position)),
        removeNode: (id) => edit(null, (g) => engine.removeNode(g, id)),
        addEdge: (s, t) => edit(null, (g) => engine.connect(g, s, t)),
        removeEdge: (id) => edit(null, (g) => engine.disconnect(g, id)),
        setHitl: (id, level) => edit(`hitl:${id}`, (g) => engine.setHitl(g, id, level)),
        moveNode: (id, position) => edit('move', (g) => ({ ok: true, state: engine.moveNode(g, id, position) })),
        resolveEvent: (i) => step((g) => engine.resolveEvent(g, i)),
        simulateQuarter: () => {
          const g = get().game;
          if (!g || g.phase !== 'ARCHITECT') return;
          set(fresh({ game: { ...g, phase: 'SIMULATING' as const } }));
          // Side effect kept here, not in the engine: a short delay so edge packets visibly flow.
          setTimeout(() => {
            const current = get().game;
            // Same object check: a quit/new game during the animation must not be simulated.
            if (current?.phase === 'SIMULATING' && current.seed === g.seed && current.quarter === g.quarter) apply(engine.runQuarter(current));
          }, SIMULATION_ANIMATION_MS);
        },
        nextQuarter: () => step(engine.advanceQuarter),
        // Blocked mid-simulation so the pending simulate timer cannot fire against the restored quarter.
        rewindToQuarter: (q) => {
          const g = get().game;
          if (g?.phase === 'SIMULATING') return set({ toast: 'Wait for the quarter to finish.' });
          step((gg) => engine.rewindToQuarter(gg, q));
        },
        dismissToast: () => set({ toast: null }),
      };
    },
    {
      name: 'moat-os:v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s): Persisted => {
        if (!s.game) return { game: null, scorecards: s.scorecards };
        const { activeEvents, ...rest } = s.game;
        return { game: { ...rest, activeEventIds: activeEvents.map((e) => e.id) }, scorecards: s.scorecards };
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Persisted>;
        return { ...current, scorecards: Array.isArray(p.scorecards) ? p.scorecards.filter(isScorecard) : [], game: revive(p.game ?? null) };
      },
    },
  ),
);
