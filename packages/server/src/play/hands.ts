import { toSurface, CENTRE, CommandError, handOf, type Command } from '@trayful/core';
import type { Player } from './players.js';
import type { TableSession } from './session.js';

/**
 * Puts the pieces in an away player's hand on the table, face down in free room, for
 * the host when a guest left holding cards and is not coming back. Only the host may,
 * since it reaches into someone else's hand, so this skips the reach check a player's
 * own commands go through; the host undoes it like any move of theirs.
 */
export function emptyHand(session: TableSession, host: string, player: Player): void {
  const { name } = player;
  if (session.roster().some((p) => p.id === player.id && p.online)) {
    throw new CommandError(`${name} is at the table; ask them to play their cards instead.`);
  }
  const ids = handOf(session.engine.state, player.id).map((piece) => piece.id);
  if (!ids.length) throw new CommandError(`${name} holds nothing.`);
  const command: Command = { type: 'move', ids, to: toSurface(CENTRE), face: 'down' };
  session.as(
    host,
    `put ${name}'s hand on the table`,
    () => session.engine.dispatch(command, host),
    [command],
  );
}
