import {
  HAND_PREFIX,
  surfacesOf,
  type Command,
  type PlayerInfo,
  type TableContents,
} from '@trayful/core';
import { fill } from '../ui/dialogs';

/** A hand to deal into: whose it is, and the place a `deal` command names. */
export interface DealHand {
  name: string;
  to: string;
}

/** At most this many cards each are offered, so the list stays short. */
const MOST_EACH = 20;

/**
 * The hands a deal goes round, in order. On a table where players sit at seats, the
 * hand of each one sitting, in the order of the seats. Otherwise everyone at the table
 * now but engines, starting left of the dealer.
 */
export function dealHands(
  table: Pick<TableContents, 'surfaces'>,
  players: readonly PlayerInfo[],
  dealer: string | undefined,
): DealHand[] {
  const sitters = surfacesOf(table).flatMap((seat) => {
    const sitter = seat.seat ? players.find((p) => p.id === seat.player) : undefined;
    return sitter ? [sitter] : [];
  });
  if (sitters.length > 0) return sitters.map(handOf);
  const here = players.filter((p) => p.online && p.role !== 'engine');
  const at = here.findIndex((p) => p.id === dealer);
  return [...here.slice(at + 1), ...here.slice(0, at + 1)].map(handOf);
}

const handOf = (player: PlayerInfo): DealHand => ({
  name: player.name,
  to: HAND_PREFIX + player.id,
});

/**
 * Deals from the one pile selected into `hands`, after asking how many cards each, or
 * nothing when a deal does not apply: not just one unlocked pile, nobody to deal to,
 * or too few cards.
 */
export function dealAction(
  table: TableContents,
  selection: string[],
  hands: DealHand[],
  command: (command: Command) => void,
): (() => void) | undefined {
  const objects = selection.map((id) => table.objects[id]);
  const pile = objects.length === 1 ? objects[0] : undefined;
  if (pile?.kind !== 'stack' || pile.locked) return undefined;
  const most = hands.length ? Math.min(MOST_EACH, Math.floor(pile.items.length / hands.length)) : 0;
  if (most < 1) return undefined;
  return () =>
    void askCount(hands, most).then((count) => {
      if (count) command({ type: 'deal', from: pile.id, to: hands.map((h) => h.to), count });
    });
}

/** Asks how many cards each hand gets, up to `most`. */
async function askCount(hands: DealHand[], most: number): Promise<number | undefined> {
  const answers = await fill({
    title: 'Deal',
    text: `One card at a time into the ${hands.length === 1 ? 'hand' : 'hands'} of ${names(hands)}.`,
    fields: [
      {
        name: 'count',
        label: 'Cards each',
        value: '1',
        options: Array.from({ length: most }, (_, i) => ({
          value: String(i + 1),
          label: String(i + 1),
        })),
      },
    ],
    action: 'Deal',
  });
  return answers && Number(answers.count);
}

/** The names in a list as one would say them: "Anna, Bo and Claude". */
export function names(hands: readonly DealHand[]): string {
  const all = hands.map((h) => h.name);
  const last = all.pop() ?? '';
  return all.length ? `${all.join(', ')} and ${last}` : last;
}
