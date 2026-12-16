// Looking through a face-down pile in private: the server sends the faces to this
// player alone, and the others see who is looking. Taking a card or putting the pile
// in a new order are ordinary commands.
import { HAND_PREFIX, type Command, type ServerMessage, type TableContents } from '@trayful/core';
import { fill } from '../ui/dialogs';

/** A pile one player is looking through: its id, how many off the top, and the cards bottom to top. */
export type Looking = NonNullable<Extract<ServerMessage, { type: 'looking' }>['look']>;

/** At most this many off the top are offered, so the list stays short. */
const MOST_TOP = 10;

/**
 * Looks through the one pile selected, after asking how much of it, or nothing when
 * looking does not apply: not one pile, an empty one, or a watcher who has not joined.
 */
export function lookAction(
  table: TableContents,
  selection: readonly string[],
  player: string | undefined,
  send: (message: { type: 'look'; id: string; top?: number }) => void,
): (() => void) | undefined {
  const pile = selection.length === 1 ? table.objects[selection[0]!] : undefined;
  if (!player || pile?.kind !== 'stack' || pile.items.length === 0) return undefined;
  return () =>
    void askHowMany(pile.items.length).then((top) => {
      if (top === 'all') send({ type: 'look', id: pile.id });
      else if (top) send({ type: 'look', id: pile.id, top });
    });
}

/** Asks how many cards off the top to look at, or the whole pile. */
async function askHowMany(count: number): Promise<number | 'all' | undefined> {
  const tops = Array.from({ length: Math.min(MOST_TOP, count - 1) }, (_, i) => ({
    value: String(i + 1),
    label: `The top ${i === 0 ? 'card' : `${i + 1} cards`}`,
  }));
  const answers = await fill({
    title: 'Look through the pile',
    text: 'Only you see the cards. The others see that you are looking.',
    fields: [
      {
        name: 'top',
        label: 'Look at',
        value: 'all',
        options: [{ value: 'all', label: `The whole pile (${count})` }, ...tops],
      },
    ],
    action: 'Look',
  });
  if (!answers) return undefined;
  return answers.top === 'all' ? 'all' : Number(answers.top);
}

/** Takes a card looked at into the player's hand. */
export function takeCommand(card: string, player: string): Command {
  return { type: 'take', id: card, to: HAND_PREFIX + player };
}

/**
 * Puts one card of a pile on its top or at its bottom, keeping the others in order.
 * Undefined when the card is not in the pile or already there.
 */
export function moveWithin(
  table: TableContents,
  look: Looking,
  card: string,
  to: 'top' | 'bottom',
): Command | undefined {
  const pile = table.objects[look.pile];
  if (pile?.kind !== 'stack' || !pile.items.includes(card)) return undefined;
  const others = pile.items.filter((id) => id !== card);
  const items = to === 'top' ? [...others, card] : [card, ...others];
  if (items.every((id, i) => id === pile.items[i])) return undefined;
  return { type: 'order', id: pile.id, items };
}
