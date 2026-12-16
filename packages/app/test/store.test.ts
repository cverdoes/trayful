import { fullView, type ServerMessage, type TableState } from '@trayful/core';
import type { ResolvedProject } from '@trayful/formats';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore, type Me } from '../src/store';
import { after, exampleTable, fakeStorage } from './helpers';

let project: ResolvedProject;
let table: TableState;
const initial = useStore.getState();

beforeAll(async () => {
  ({ project, table } = await exampleTable());
});

beforeEach(() => {
  useStore.setState(initial, true);
});

const state = (revision: number, on = table, activity?: object): ServerMessage =>
  ({
    type: 'state',
    state: fullView(on),
    revision,
    canUndo: true,
    canRedo: false,
    activity,
  }) as ServerMessage;

describe('select', () => {
  it('replaces, adds to or toggles the selection', () => {
    const { select } = useStore.getState();
    select(['a', 'b']);
    select(['b', 'c'], 'add');
    expect(useStore.getState().selection).toEqual(['a', 'b', 'c']);
    select(['a', 'd'], 'toggle');
    expect(useStore.getState().selection).toEqual(['b', 'c', 'd']);
    select(['e']);
    expect(useStore.getState().selection).toEqual(['e']);
  });
});

describe('receive', () => {
  it('follows the playtest recorded at the table', () => {
    const { receive } = useStore.getState();
    receive({
      type: 'playtest',
      playtest: { id: 'p-1', started: '2026-11-30T14:00:00Z', notes: 0 },
    });
    expect(useStore.getState().playtest?.id).toBe('p-1');
    receive({ type: 'playtest' });
    expect(useStore.getState().playtest).toBeUndefined();
  });

  it('takes newer tables and ignores older ones', () => {
    const { receive } = useStore.getState();
    receive(state(3));
    expect(useStore.getState()).toMatchObject({ revision: 3, canUndo: true });
    receive(state(2, { ...table, objects: {} }));
    expect(useStore.getState().table?.objects).toBe(table.objects);
  });

  it('sets dice tumbling whoever rolled them, but not for an undo', () => {
    useStore.setState({ me: { player: { id: 'ann' } } as Me });
    const rolled = {
      by: 'person',
      player: 'ann',
      text: 'rolled',
      motion: { kind: 'roll', ids: ['d6.1'] },
    };
    useStore.getState().receive(state(1, table, rolled));
    expect(useStore.getState().moving).toEqual({
      'd6.1': { kind: 'roll', at: expect.any(Number) },
    });
    useStore.setState({ moving: {} });
    useStore.getState().receive(state(2, table, { by: 'person', text: 'undid their last change' }));
    expect(useStore.getState().moving).toEqual({});
  });

  it('drops selected and hovered objects that went into a stack or away', () => {
    useStore.getState().select(['action-card.raid.1', 'coins', 'gone']);
    useStore.setState({ hovered: 'action-card.raid.1' });
    const stacked = after(project, table, {
      type: 'stack',
      ids: ['action-card.raid.1'],
      onto: 'deck:actions',
    });
    useStore.getState().receive(state(1, stacked));
    expect(useStore.getState()).toMatchObject({ selection: ['coins'], hovered: undefined });
  });

  it('keeps the hovered object while it stays on the table', () => {
    useStore.setState({ hovered: 'coins' });
    useStore.getState().receive(state(1));
    expect(useStore.getState().hovered).toBe('coins');
  });

  it('shows what someone else did, but not what this player did', () => {
    useStore.setState({
      me: {
        player: { id: 'alice', name: 'Alice', color: 'red', kind: 'person', role: 'host' },
        host: true,
        invited: false,
        joined: true,
      },
    });
    const { receive } = useStore.getState();
    receive(state(1, table, { text: 'drew a card', by: 'agent', player: 'agent' }));
    expect(useStore.getState().activity).toMatchObject({
      name: 'Agent',
      agent: true,
      text: 'drew a card',
    });
    receive(
      state(2, table, { text: 'flipped a card', by: 'person', player: 'alice', name: 'Alice' }),
    );
    expect(useStore.getState().activity?.text).toBe('drew a card');
    expect(useStore.getState().recent).toMatchObject([
      { name: 'Alice', text: 'flipped a card', mine: true },
      { name: 'Agent', text: 'drew a card', mine: false },
    ]);
  });

  it('shows the spots players point at', () => {
    const { receive } = useStore.getState();
    receive({ type: 'pointed', player: 'alice', at: [1, 2] });
    expect(useStore.getState().points).toMatchObject([
      { player: 'alice', surface: 'centre', at: [1, 2] },
    ]);
  });

  it('keeps the pile this player looks through, and who else is looking', () => {
    const { receive } = useStore.getState();
    receive({ type: 'looking', look: { pile: 'deck:actions', top: 1, cards: [] } });
    receive({ type: 'lookers', lookers: [{ player: 'bo', pile: 'deck:actions' }] });
    expect(useStore.getState().look).toEqual({ pile: 'deck:actions', top: 1, cards: [] });
    expect(useStore.getState().lookers).toEqual([{ player: 'bo', pile: 'deck:actions' }]);
    receive({ type: 'looking' });
    expect(useStore.getState().look).toBeUndefined();
  });

  it('makes the chip of a hidden surface pulse when someone else changes it', () => {
    const split = after(
      project,
      table,
      { type: 'addSurface', id: 'side' },
      { type: 'move', ids: ['worker.red.1'], to: 'surface:side' },
    );
    const { receive } = useStore.getState();
    vi.stubGlobal('localStorage', fakeStorage());
    receive(state(1, split));
    expect(useStore.getState().surfaceChoice).toBeUndefined();
    useStore.setState({ surfaceChoice: { preset: 'centre' } });
    const moved = after(project, split, { type: 'move', ids: ['worker.red.1'], by: [5, 0] });
    receive(state(2, moved, { text: 'moved', by: 'agent' }));
    expect(useStore.getState().pulses.side).toBeGreaterThan(0);
    expect(useStore.getState().pulses.centre).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('keeps the project, its problems, the players and errors', () => {
    const { receive } = useStore.getState();
    receive({ type: 'problems', problems: ['bad file'] });
    expect(useStore.getState().problems).toEqual(['bad file']);
    receive({ type: 'project', view: { project: 'p' } } as ServerMessage);
    expect(useStore.getState()).toMatchObject({ view: { project: 'p' }, problems: undefined });
    receive({ type: 'players', players: [] });
    receive({ type: 'error', message: 'No.' });
    expect(useStore.getState()).toMatchObject({ error: { message: 'No.' }, redrawKey: 1 });
    receive({ type: 'snapshot-request', id: 'x' });
    expect(useStore.getState().revision).toBe(-1);
  });
});
