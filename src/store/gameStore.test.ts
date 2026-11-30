import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_UNDO, previousLessonKeys, useGameStore, type SavedScorecard } from './gameStore';

describe('previousLessonKeys', () => {
  const card = (seed: number, lessonKeys: unknown) => ({ seed, lessonKeys }) as unknown as SavedScorecard;

  it('reads the most recent other run and ignores malformed saved keys', () => {
    expect(previousLessonKeys([card(1, ['a']), card(2, ['b', 3, null]), card(3, ['c'])], 1)).toEqual(['b']);
    expect(previousLessonKeys([card(1, 'oops')], 2)).toEqual([]);
    expect(previousLessonKeys([card(1, ['a'])], 1)).toEqual([]);
    expect(previousLessonKeys([], 1)).toEqual([]);
  });
});

const store = () => useGameStore.getState();
const hitlOf = (id: string) => store().game!.nodes.find((n) => n.instanceId === id)!.hitlLevel;

describe('undo / redo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    store().startGame('B2B_SAAS');
  });

  it('undoes and redoes board edits, newest first', () => {
    const start = store().game!;
    const wrapper = start.nodes.find((n) => n.nodeDefId === 'ai_frontier_wrapper')!.instanceId;
    store().setHitl(wrapper, 80);
    vi.advanceTimersByTime(1000);
    store().addNode('data_raw_crm', { x: 50, y: 370 });
    expect(store().past).toHaveLength(2);

    store().undo();
    expect(store().game!.nodes).toHaveLength(start.nodes.length);
    expect(hitlOf(wrapper)).toBe(80);
    store().undo();
    expect(store().game).toBe(start);
    store().undo(); // nothing left: no-op
    expect(store().game).toBe(start);

    store().redo();
    store().redo();
    expect(store().game!.nodes).toHaveLength(start.nodes.length + 1);
    expect(store().future).toHaveLength(0);
  });

  it(`keeps at most ${MAX_UNDO} steps and merges one slider drag into one step`, () => {
    const wrapper = store().game!.nodes.find((n) => n.nodeDefId === 'ai_frontier_wrapper')!.instanceId;
    for (const level of [55, 60, 65, 70]) store().setHitl(wrapper, level); // one drag
    expect(store().past).toHaveLength(1);
    for (let i = 0; i < 8; i++) {
      vi.advanceTimersByTime(1000);
      store().setHitl(wrapper, i % 2 ? 20 : 30);
    }
    expect(store().past).toHaveLength(MAX_UNDO);
  });

  it('a new edit clears redo, and simulating the quarter clears the history', () => {
    const wrapper = store().game!.nodes.find((n) => n.nodeDefId === 'ai_frontier_wrapper')!.instanceId;
    store().setHitl(wrapper, 80);
    store().undo();
    expect(store().future).toHaveLength(1);
    store().setHitl(wrapper, 20);
    expect(store().future).toHaveLength(0);
    store().simulateQuarter();
    expect(store().past).toHaveLength(0);
    store().undo(); // blocked mid-simulation and with no history
    expect(store().game!.phase).toBe('SIMULATING');
  });

  it('separate placements stay separate steps, and a rejected rewind keeps the history', () => {
    store().addNode('data_raw_crm', { x: 50, y: 370 });
    store().addNode('data_raw_crm', { x: 210, y: 370 }); // within the merge window, but adds never merge
    expect(store().past).toHaveLength(2);
    store().rewindToQuarter(5); // not reached yet: rejected
    expect(store().past).toHaveLength(2);
  });
});
