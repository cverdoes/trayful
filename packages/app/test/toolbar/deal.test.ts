import type { Command, PlayerInfo, TableState } from '@trayful/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { dealAction, dealHands, names } from '../../src/toolbar/deal';
import { useDialogs } from '../../src/ui/dialogs';
import { exampleTable } from '../helpers';

let table: TableState;

beforeAll(async () => {
  ({ table } = await exampleTable());
});

const player = (id: string, more: Partial<PlayerInfo> = {}): PlayerInfo => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  color: 'red',
  kind: 'person',
  role: 'guest',
  online: true,
  ...more,
});

const players = [
  player('anna', { role: 'host' }),
  player('bo'),
  player('claude', { kind: 'agent', role: 'agent' }),
  player('dora', { online: false }),
  player('referee', { kind: 'agent', role: 'engine' }),
];

describe('dealHands', () => {
  it('goes round everyone here but engines, starting left of the dealer', () => {
    expect(dealHands(table, players, 'bo')).toEqual([
      { name: 'Claude', to: 'hand:claude' },
      { name: 'Anna', to: 'hand:anna' },
      { name: 'Bo', to: 'hand:bo' },
    ]);
  });

  it('starts at the first player when the dealer is not among them', () => {
    expect(dealHands(table, players, undefined).map((h) => h.to)).toEqual([
      'hand:anna',
      'hand:bo',
      'hand:claude',
    ]);
  });

  it('deals only to the players sitting at seats, in the order of the seats', () => {
    const seated: Pick<TableState, 'surfaces'> = {
      surfaces: [
        { id: 'red', name: 'Red farm', seat: true, player: 'bo' },
        { id: 'green', name: 'Green farm', seat: true },
        { id: 'blue', name: 'Blue farm', seat: true, player: 'anna' },
        { id: 'pool', name: 'Pool' },
      ],
    };
    expect(dealHands(seated, players, 'anna')).toEqual([
      { name: 'Bo', to: 'hand:bo' },
      { name: 'Anna', to: 'hand:anna' },
    ]);
  });
});

describe('dealAction', () => {
  const round = () => dealHands(table, players, 'anna');
  const deck = () => Object.values(table.objects).find((o) => o.kind === 'stack')!;

  it('applies to one unlocked pile with a card for everyone', () => {
    expect(dealAction(table, [deck().id], round(), () => undefined)).toBeTypeOf('function');
  });

  it('does not apply to other selections, or with too few cards or nobody to deal to', () => {
    const none = (selection: string[], who: PlayerInfo[] = players, on = table) =>
      dealAction(on, selection, dealHands(on, who, 'anna'), () => undefined);
    expect(none([])).toBeUndefined();
    expect(none([deck().id, 'main-board'])).toBeUndefined();
    expect(none(['main-board'])).toBeUndefined();
    expect(none([deck().id], [])).toBeUndefined();
    const many = Array.from({ length: 6 }, (_, i) => player(`p${i}`));
    expect(none([deck().id], many)).toBeUndefined();
    const locked = {
      ...table,
      objects: { ...table.objects, [deck().id]: { ...deck(), locked: true } },
    };
    expect(none([deck().id], players, locked)).toBeUndefined();
  });

  it('deals the count picked round the hands, and nothing when the dialog is closed', async () => {
    const sent: Command[] = [];
    const deal = dealAction(table, [deck().id], round(), (c) => sent.push(c))!;
    deal();
    const open = useDialogs.getState().open;
    expect(open?.kind === 'form' && open.question.fields[0]?.options).toHaveLength(1);
    expect(sent).toEqual([]);
    if (open?.kind === 'form') open.answer({ count: '1' });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      type: 'deal',
      from: deck().id,
      to: ['hand:bo', 'hand:claude', 'hand:anna'],
      count: 1,
    });
    deal();
    const again = useDialogs.getState().open;
    if (again?.kind === 'form') again.answer(undefined);
    await Promise.resolve();
    expect(sent).toHaveLength(1);
  });
});

describe('names', () => {
  it('lists names as one would say them', () => {
    const hand = (name: string) => ({ name, to: '' });
    expect(names([])).toBe('');
    expect(names([hand('Anna')])).toBe('Anna');
    expect(names([hand('Anna'), hand('Bo'), hand('Claude')])).toBe('Anna, Bo and Claude');
  });
});
