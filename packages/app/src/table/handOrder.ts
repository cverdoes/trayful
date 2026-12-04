// Putting the cards in your hand in the order you want: drag one onto another, or sort.
import { HAND_PREFIX, type Command } from '@trayful/core';

/**
 * The hand's cards with `moving` taken out and put back just before `before`, or
 * at the end. Undefined when that changes nothing.
 */
export function movedInHand(
  ids: readonly string[],
  moving: string,
  before: string | undefined,
): string[] | undefined {
  if (!ids.includes(moving) || moving === before) return undefined;
  const rest = ids.filter((id) => id !== moving);
  const at = before === undefined ? rest.length : rest.indexOf(before);
  if (at < 0) return undefined;
  const next = [...rest.slice(0, at), moving, ...rest.slice(at)];
  return next.every((id, i) => id === ids[i]) ? undefined : next;
}

/**
 * The hand's cards sorted by what they are, so cards of a kind sit together, in
 * the order of their numbers. Undefined when they already are.
 */
export function sortedHand(ids: readonly string[]): string[] | undefined {
  const next = [...ids].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return next.every((id, i) => id === ids[i]) ? undefined : next;
}

/** The command that puts a player's hand in this order, left to right. */
export function orderHand(player: string, items: string[]): Command {
  return { type: 'order', id: HAND_PREFIX + player, items };
}
