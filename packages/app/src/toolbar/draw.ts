// Drawing from a pile: one card beside it, or with Shift held, as many as asked,
// from the top or the bottom, beside the pile or into the player's hand.
import { HAND_PREFIX, type Command } from '@trayful/core';
import { fill } from '../ui/dialogs';
import { useStore } from '../store';

type Draw = Extract<Command, { type: 'draw' }>;

/** What a player asked to draw: how many, from where in the pile, and where to. */
export interface DrawAnswer {
  count: number;
  bottom: boolean;
  /** Into the player's hand, rather than beside the pile. */
  hand: boolean;
}

/** At most this many cards are offered, so the list stays short. */
const MOST = 20;

/** The draw for an answer, from the one-card draw beside the pile. */
export function drawFor(beside: Draw, answer: DrawAnswer, player: string | undefined): Draw {
  const { surface, ...rest } = beside;
  const where = answer.hand && player ? { to: HAND_PREFIX + player } : { surface };
  return { ...rest, ...where, count: answer.count, ...(answer.bottom ? { bottom: true } : {}) };
}

/**
 * Draws the top card beside the pile, or with Shift held asks how many, from the top
 * or the bottom, and where to, first.
 */
export function drawAction(
  beside: Draw,
  size: number,
  command: (command: Command) => void,
): () => void {
  return () => {
    const { shiftDown, me } = useStore.getState();
    if (!shiftDown) return command(beside);
    const player = me?.player?.id;
    void askDraw(size, player !== undefined).then((answer) => {
      if (answer) command(drawFor(beside, answer, player));
    });
  };
}

/** Asks how many to draw from a pile of `size`, from where, and where to. */
async function askDraw(size: number, seated: boolean): Promise<DrawAnswer | undefined> {
  const counts = Array.from({ length: Math.min(MOST, size) }, (_, i) => ({
    value: String(i + 1),
    label: i === 0 ? '1 card' : `${i + 1} cards`,
  }));
  const answers = await fill({
    title: 'Draw from the pile',
    fields: [
      { name: 'count', label: 'How many', value: '1', options: counts },
      {
        name: 'from',
        label: 'From',
        value: 'top',
        options: [
          { value: 'top', label: 'The top' },
          { value: 'bottom', label: 'The bottom' },
        ],
      },
      {
        name: 'to',
        label: 'To',
        value: 'beside',
        options: seated
          ? [
              { value: 'beside', label: 'Beside the pile' },
              { value: 'hand', label: 'My hand' },
            ]
          : [],
      },
    ],
    action: 'Draw',
  });
  if (!answers) return undefined;
  return {
    count: Number(answers.count),
    bottom: answers.from === 'bottom',
    hand: answers.to === 'hand',
  };
}
