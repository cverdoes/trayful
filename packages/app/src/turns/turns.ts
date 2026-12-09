// What the table shows of turns: whose it is, what the turn menu offers, and which
// seat to ring. Turns are a reminder; nothing here stops anyone moving.
import {
  surfacesOf,
  turnAfter,
  turnOrder,
  type Command,
  type PlayerInfo,
  type TableView,
} from '@trayful/core';
import type { MenuItem } from '../ui/Menu';

/** The players turns can go to when nobody sits: everyone here but engines, people first. */
export function startingOrder(players: readonly PlayerInfo[]): string[] {
  return players.filter((p) => p.online && p.role !== 'engine').map((p) => p.id);
}

/**
 * The command that starts keeping turns: with the first seated player, or while nobody
 * sits, with the players here in the order the player list shows them.
 */
export function startTurns(table: TableView, players: readonly PlayerInfo[]): Command {
  if (turnOrder(table).length > 0) return { type: 'setTurn', round: 1 };
  const order = startingOrder(players);
  return order.length > 0 ? { type: 'setTurn', round: 1, order } : { type: 'setTurn', round: 1 };
}

/** A player's name, or their id for someone the table does not list. */
function nameOf(players: readonly PlayerInfo[], id: string): string {
  return players.find((p) => p.id === id)?.name ?? id;
}

/** Whose turn the chip says it is: "Your turn", a name, or "Everyone". */
export function whoseTurn(table: TableView, players: readonly PlayerInfo[], me?: string): string {
  const player = table.turn?.player;
  if (player === undefined) return 'Everyone';
  return player === me ? 'Your turn' : nameOf(players, player);
}

/** What End turn does, in words: who goes next, or which round starts. */
export function endTurnHint(table: TableView, players: readonly PlayerInfo[]): string {
  const next = table.turn && turnAfter(table.turn, turnOrder(table));
  if (!next) return 'Nobody sits at a seat, so there is no one to pass the turn to';
  if (next.player === undefined) return `Start round ${next.round}`;
  const round = next.round === table.turn?.round ? '' : `, round ${next.round}`;
  return `Pass the turn to ${nameOf(players, next.player)}${round}`;
}

/**
 * The turn menu: end the turn, make it someone else's or everyone's, start the next
 * round, or stop keeping turns. Anyone at the table may pick any of them.
 */
export function turnItems(
  table: TableView,
  players: readonly PlayerInfo[],
  command: (command: Command) => void,
): MenuItem[] {
  const turn = table.turn;
  if (!turn) return [];
  const others = [...new Set([...turnOrder(table), ...startingOrder(players)])].filter(
    (id) => id !== turn.player,
  );
  return [
    {
      label: 'End turn',
      icon: 'right',
      description: endTurnHint(table, players),
      disabled: !turnAfter(turn, turnOrder(table)),
      onSelect: () => command({ type: 'endTurn' }),
    },
    ...others.map((id) => ({
      label: `Make it ${nameOf(players, id)}'s turn`,
      onSelect: () => command({ type: 'setTurn', player: id }),
    })),
    ...(turn.player === undefined
      ? []
      : [
          {
            label: "Make it everyone's turn",
            description: 'For a round people play at the same time',
            onSelect: () => command({ type: 'setTurn', everyone: true }),
          },
        ]),
    {
      label: `Start round ${turn.round + 1}`,
      onSelect: () => command({ type: 'setTurn', round: turn.round + 1 }),
    },
    {
      label: 'Stop keeping turns',
      icon: 'stop',
      separated: true,
      onSelect: () => command({ type: 'stopTurns' }),
    },
  ];
}

/** The seat of the player whose turn it is, to ring on the table. */
export function turnSeat(table: TableView): string | undefined {
  const player = table.turn?.player;
  if (player === undefined) return undefined;
  return surfacesOf(table).find((s) => s.player === player)?.id;
}
