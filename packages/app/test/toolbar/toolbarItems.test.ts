import type { Command, ProjectView, TableView } from '@trayful/core';
import { describe, expect, it } from 'vitest';
import { useStore } from '../../src/store';
import { moreItems, selectionButtons } from '../../src/toolbar/toolbarItems';

const view = { project: 'harvest-moon', table: 'table-1' } as ProjectView;
const noop = () => undefined;

describe('selectionButtons', () => {
  it('shows no buttons when nothing applies to the selection', () => {
    expect(selectionButtons({ lockLabel: 'Lock', layoutLabel: 'Fan' })).toEqual([]);
  });

  it('shows only the actions that apply, in toolbar order, with their current labels', () => {
    const buttons = selectionButtons({
      lockLabel: 'Unlock',
      layoutLabel: 'Spread',
      lock: noop,
      layout: noop,
      flip: noop,
    });
    expect(buttons.map((b) => [b.label, b.title, b.keys, b.rare ?? false])).toEqual([
      ['Flip', undefined, 'F', false],
      ['Spread', 'Spread the pile', 'V', true],
      ['Unlock', undefined, 'L', true],
    ]);
  });
});

describe('moreItems', () => {
  it('lets the host print, invite and playtest, with the grid and starting over set apart', () => {
    const items = moreItems(view, true);
    expect(items.map((i) => [i.label, i.separated ?? false])).toEqual([
      ['Print and export', false],
      ['Invite players…', false],
      ['Start playtest', false],
      ['Save as setup…', false],
      ['Snap to a grid', true],
      ['Start over…', false],
      ['Take the tour', true],
    ]);
    items[1]!.onSelect();
    expect(useStore.getState().inviteOpen).toBe(true);
  });

  it('offers no second playtest while one is recording', () => {
    const start = moreItems(view, true, true).find((i) => i.label === 'Start playtest');
    expect(start).toMatchObject({ disabled: true });
  });

  it('only offers the grid, starting over and the tour to a guest', () => {
    expect(moreItems(view, false).map((i) => [i.label, i.separated])).toEqual([
      ['Snap to a grid', false],
      ['Start over…', undefined],
      ['Take the tour', true],
    ]);
  });

  it('offers anyone to start keeping turns, until someone does', () => {
    const sent: Command[] = [];
    const table: TableView = {
      format: 'trayful/1',
      table: 't',
      seed: 0,
      rng: 0,
      objects: {},
      hands: {},
      bags: {},
    };
    useStore.setState({ table, players: [], command: (c) => sent.push(c) });
    const start = moreItems(view, false).find((i) => i.label === 'Start turns');
    start!.onSelect();
    expect(sent).toEqual([{ type: 'setTurn', round: 1 }]);
    useStore.setState({ table: { ...table, turn: { round: 1 } } });
    expect(moreItems(view, false).map((i) => i.label)).not.toContain('Start turns');
    useStore.setState({ table: undefined });
  });

  it('turns the grid on and off, and says so', () => {
    useStore.setState({ softGrid: false });
    moreItems(view, false)[0]!.onSelect();
    expect(useStore.getState()).toMatchObject({ softGrid: true, activity: { name: 'Grid on' } });
    expect(moreItems(view, false)[0]!.label).toBe('Turn the grid off');
    moreItems(view, false)[0]!.onSelect();
    expect(useStore.getState().softGrid).toBe(false);
  });
});
