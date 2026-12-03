import type { Command } from '@trayful/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawAction, drawFor } from '../../src/toolbar/draw';
import { useStore } from '../../src/store';
import { useDialogs } from '../../src/ui/dialogs';

const beside: Extract<Command, { type: 'draw' }> = {
  type: 'draw',
  from: 'deck:actions',
  to: [80, 20],
  surface: 'anna',
};

afterEach(() => useStore.setState({ shiftDown: false, me: undefined }));

describe('drawing several', () => {
  it('draws as many as asked beside the pile, from the top or the bottom', () => {
    expect(drawFor(beside, { count: 3, bottom: false, hand: false }, 'anna')).toEqual({
      ...beside,
      count: 3,
    });
    expect(drawFor(beside, { count: 2, bottom: true, hand: false }, 'anna')).toEqual({
      ...beside,
      count: 2,
      bottom: true,
    });
  });

  it('draws into the player’s hand when asked', () => {
    expect(drawFor(beside, { count: 2, bottom: false, hand: true }, 'anna')).toEqual({
      type: 'draw',
      from: 'deck:actions',
      to: 'hand:anna',
      count: 2,
    });
  });

  it('draws one beside the pile at once, and asks first with Shift held', async () => {
    const sent: Command[] = [];
    const draw = drawAction(beside, 5, (c) => sent.push(c));
    draw();
    expect(sent).toEqual([beside]);

    const player = {
      id: 'anna',
      name: 'Anna',
      color: 'red',
      kind: 'person',
      role: 'host',
    } as const;
    useStore.setState({
      shiftDown: true,
      me: { player, host: true, invited: false, joined: true },
    });
    draw();
    const open = useDialogs.getState().open;
    expect(open?.kind === 'form' && open.question.fields[0]?.options).toHaveLength(5);
    if (open?.kind === 'form') open.answer({ count: '2', from: 'bottom', to: 'hand' });
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({
      type: 'draw',
      from: 'deck:actions',
      to: 'hand:anna',
      count: 2,
      bottom: true,
    });
  });
});
