import type { Stack, TableState } from '@trayful/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { lookAction, moveWithin, takeCommand, type Looking } from '../../src/table/looking';
import { useDialogs } from '../../src/ui/dialogs';
import { exampleTable } from '../helpers';

let table: TableState;
const DECK = 'deck:actions';

beforeAll(async () => {
  ({ table } = await exampleTable());
});

const items = () => (table.objects[DECK] as Stack).items;

/** Answers the open form with `top`, and waits for what it sends. */
async function answer(top: string | undefined): Promise<void> {
  const open = useDialogs.getState().open;
  if (open?.kind !== 'form') throw new Error('no form open');
  open.answer(top === undefined ? undefined : { top });
  await Promise.resolve();
  await Promise.resolve();
}

describe('lookAction', () => {
  it('asks how much of the one pile selected to look at, and asks the server', async () => {
    const send = vi.fn();
    lookAction(table, [DECK], 'anna', send)!();
    const open = useDialogs.getState().open;
    const options = open?.kind === 'form' ? open.question.fields[0]?.options : undefined;
    const values = typeof options === 'function' ? [] : (options ?? []).map((o) => o.value);
    expect(values.slice(0, 3)).toEqual(['all', '1', '2']);
    await answer('3');
    expect(send).toHaveBeenLastCalledWith({ type: 'look', id: DECK, top: 3 });
    lookAction(table, [DECK], 'anna', send)!();
    await answer('all');
    expect(send).toHaveBeenLastCalledWith({ type: 'look', id: DECK });
    lookAction(table, [DECK], 'anna', send)!();
    await answer(undefined);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not apply to watchers, pieces, or more than one thing', () => {
    expect(lookAction(table, [DECK], undefined, vi.fn())).toBeUndefined();
    expect(lookAction(table, ['coins'], 'anna', vi.fn())).toBeUndefined();
    expect(lookAction(table, [DECK, 'coins'], 'anna', vi.fn())).toBeUndefined();
  });
});

describe('moving a card within the pile looked at', () => {
  const look = (): Looking => ({ pile: DECK, cards: [] });

  it('puts it on top or at the bottom, keeping the others in order', () => {
    const [bottom, second] = items();
    const top = items().at(-1)!;
    expect(moveWithin(table, look(), second!, 'top')).toEqual({
      type: 'order',
      id: DECK,
      items: [...items().filter((id) => id !== second), second],
    });
    expect(moveWithin(table, look(), top, 'bottom')).toEqual({
      type: 'order',
      id: DECK,
      items: [top, ...items().slice(0, -1)],
    });
    expect(moveWithin(table, look(), bottom!, 'bottom')).toBeUndefined();
    expect(moveWithin(table, look(), 'coins', 'top')).toBeUndefined();
  });

  it('takes a card into the player’s hand', () => {
    expect(takeCommand('hidden-1', 'anna')).toEqual({
      type: 'take',
      id: 'hidden-1',
      to: 'hand:anna',
    });
  });
});
