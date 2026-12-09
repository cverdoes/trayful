// Turns: whose turn it is and the round, as a reminder at the table. Nothing here
// refuses a move; anyone can still change the table at any time.
import type { TableTurn } from '@trayful/formats/browser';
import type { TableState } from './state.js';
import { surfacesOf } from './surfaces.js';

export type { TableTurn };

/**
 * Who takes turns, in order: the players sitting at seats, in seat order, or while
 * nobody sits, the table's own list from when turns started.
 */
export function turnOrder(state: Pick<TableState, 'surfaces' | 'turn'>): string[] {
  const seated = surfacesOf(state).flatMap((s) => (s.player === undefined ? [] : [s.player]));
  return seated.length > 0 ? seated : [...(state.turn?.order ?? [])];
}

/**
 * The turn after `turn`: the next player in `order`, starting a new round after the
 * last; for everyone's turn, the next round. A player no longer in the order hands
 * the turn to the first player, in the same round.
 */
export function turnAfter(turn: TableTurn, order: readonly string[]): TableTurn | undefined {
  if (turn.player === undefined) return { ...turn, round: turn.round + 1 };
  if (order.length === 0) return undefined;
  const at = order.indexOf(turn.player);
  if (at < 0) return { ...turn, player: order[0]! };
  const wraps = at + 1 >= order.length;
  return {
    ...turn,
    round: wraps ? turn.round + 1 : turn.round,
    player: order[wraps ? 0 : at + 1]!,
  };
}
