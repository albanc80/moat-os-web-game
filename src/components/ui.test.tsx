// @vitest-environment jsdom
// Component tests for the panels players act through: Inbox (events, critical alerts), Simulate, undo/redo.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENT_DECK } from '../data/eventDeck';
import { newGame, optionBlocker } from '../engine/game';
import { careful, playthrough, reckless, riskyStarter } from '../engine/testUtils';
import { useGameStore } from '../store/gameStore';
import type { GameState } from '../types/game';
import EndGameModal from './EndGameModal';
import RightDrawer from './RightDrawer';
import TopHUD from './TopHUD';

const load = (game: GameState) => act(() => useGameStore.setState({ game, past: [], future: [], toast: null }));
const inboxTab = () => screen.getByRole('tab', { name: /inbox/i });

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Inbox critical alert card', () => {
  it('shows a critical alert card and a badge when the board will cause an incident', () => {
    load(riskyStarter(newGame('B2B_SAAS', 7)));
    render(<RightDrawer />);
    expect(within(inboxTab()).getByText(/critical alert/i)).toBeTruthy(); // badge, announced to screen readers
    fireEvent.click(inboxTab());
    const card = screen.getByRole('article', { name: /critical alert/i });
    expect(card.textContent).toMatch(/will cause an incident/);
    expect(card.textContent).toMatch(/before you press Simulate/);
  });

  it('shows no alert on the safe v1.1 starter board', () => {
    load(newGame('GOVTECH', 7));
    render(<RightDrawer />);
    fireEvent.click(inboxTab());
    expect(screen.queryByRole('article', { name: /critical alert/i })).toBeNull();
    expect(screen.getByText(/No decisions waiting/)).toBeTruthy();
  });
});

describe('Inbox decision', () => {
  it('opens on a pending event, resolves it on click and returns to Goals', () => {
    const event = EVENT_DECK[0];
    const state: GameState = { ...newGame('B2B_SAAS', 7), phase: 'EVENT', activeEvents: [event] };
    const pick = optionBlocker(state, 1) ? 0 : 1;
    expect(optionBlocker(state, pick)).toBeNull();
    load(state);
    render(<RightDrawer />);
    expect(inboxTab().getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: event.title })).toBeTruthy();

    const option = screen.getByRole('button', { name: new RegExp(event.options[pick].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });
    fireEvent.click(option);
    const g = useGameStore.getState().game!;
    expect(g.activeEvents).toHaveLength(0);
    expect(g.phase).toBe('ARCHITECT');
    expect(screen.getByRole('tab', { name: /goals/i }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('Simulate button', () => {
  it('is blocked while a decision is pending', () => {
    load({ ...newGame('B2B_SAAS', 7), phase: 'EVENT', activeEvents: [EVENT_DECK[0]] });
    render(<TopHUD />);
    expect((screen.getByRole('button', { name: /resolve inbox first/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('runs the quarter and moves to the summary', () => {
    vi.useFakeTimers();
    load(newGame('B2B_SAAS', 7));
    render(<TopHUD />);
    fireEvent.click(screen.getByRole('button', { name: /simulate q1/i }));
    expect(useGameStore.getState().game!.phase).toBe('SIMULATING');
    act(() => vi.runAllTimers());
    const g = useGameStore.getState().game!;
    expect(g.phase).toBe('SUMMARY');
    expect(g.lastReport!.incidents).toEqual([]);
  });
});

describe('undo and redo', () => {
  it('undoes a placement and a station move, then redoes them', () => {
    load({ ...newGame('B2B_SAAS', 7) });
    const store = useGameStore.getState();
    const start = useGameStore.getState().game!;
    act(() => store.addNode('data_etl_pipeline', { x: 300, y: 300 }));
    const placed = useGameStore.getState().game!;
    expect(placed.nodes).toHaveLength(start.nodes.length + 1);
    act(() => store.moveNode('n_starter_ai', { x: 600, y: 120 }));
    expect(useGameStore.getState().past).toHaveLength(2);

    act(() => store.undo());
    const ai = (g: GameState) => g.nodes.find((n) => n.instanceId === 'n_starter_ai')!.position;
    expect(ai(useGameStore.getState().game!)).toEqual(ai(start));
    act(() => store.undo());
    expect(useGameStore.getState().game!.nodes).toHaveLength(start.nodes.length);
    act(() => store.redo());
    expect(useGameStore.getState().game!.nodes).toHaveLength(placed.nodes.length);
  });
});

describe('end-of-run debrief', () => {
  it('explains a bankruptcy with what worked and what to try next', () => {
    load(playthrough('B2B_SAAS', reckless));
    render(<EndGameModal />);
    const debrief = screen.getByRole('region', { name: /run debrief/i });
    expect(within(debrief).getByRole('heading', { name: 'What worked' })).toBeTruthy();
    expect(within(debrief).getByRole('heading', { name: /why the run ended/i })).toBeTruthy();
    expect(debrief.textContent).toMatch(/biggest bill/);
  });

  it('credits a winning run with its vertical targets', () => {
    load(playthrough('GOVTECH', careful));
    render(<EndGameModal />);
    const debrief = screen.getByRole('region', { name: /run debrief/i });
    expect(within(debrief).getByRole('heading', { name: 'What to try next run' })).toBeTruthy();
    expect(debrief.textContent).toMatch(/Hit the GovTech target "Zero incidents"/);
  });
});
