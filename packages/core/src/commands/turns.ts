// Commands that keep turns: pass the turn on, say whose it is, or stop keeping them.
import { Slug } from '@trayful/formats/browser';
import { turnAfter, turnOrder, type TableTurn } from '../table/turns.js';
import { CommandError, type Transaction } from './transaction.js';

/** The most players a turn order lists, far more than sit at any table. */
const MAX_ORDER = 100;

/** What `setTurn` can say: whose turn, the round, and who takes turns while nobody sits. */
export interface TurnFields {
  /** The player whose turn it is now. */
  player?: string;
  /** Make it everyone's turn, for a round people play at the same time. */
  everyone?: boolean;
  round?: number;
  /** Who takes turns, in order, while nobody sits at a seat. */
  order?: string[];
}

/** Passes the turn on: to the next player in turn order, or for everyone's turn, the next round. */
export function endTurn(tx: Transaction): void {
  if (!tx.turn)
    throw new CommandError('Nobody keeps turns at this table yet; set whose turn it is.');
  const next = turnAfter(tx.turn, turnOrder(tx.current()));
  if (!next)
    throw new CommandError(
      'Nobody sits at a seat and no turn order was given, so there is no one to pass the turn to.',
    );
  tx.turn = next;
}

/**
 * Says whose turn it is and which round, starting turns when nobody keeps them yet.
 * Left out, the player stays as it was; a new turn starts with the first player in
 * turn order, or everyone when there is no order, in round 1.
 */
export function setTurn(tx: Transaction, fields: TurnFields): void {
  checkTurn(fields);
  const was = tx.turn;
  const order = fields.order ?? was?.order;
  const first = turnOrder({
    surfaces: tx.surfaces,
    ...(order ? { turn: { round: 1, order } } : {}),
  })[0];
  const kept = was ? was.player : first;
  const who = fields.everyone ? undefined : (fields.player ?? kept);
  const turn: TableTurn = { round: fields.round ?? was?.round ?? 1 };
  if (who !== undefined) turn.player = who;
  if (order?.length) turn.order = [...new Set(order)];
  tx.turn = turn;
}

/** Throws when `setTurn` is told something it cannot be. */
function checkTurn({ player, everyone, round, order = [] }: TurnFields): void {
  if (player !== undefined && everyone)
    throw new CommandError('Give a player or everyone, not both.');
  if (order.length > MAX_ORDER)
    throw new CommandError(`A turn order lists at most ${MAX_ORDER} players.`);
  for (const id of player === undefined ? order : [player, ...order])
    if (!Slug.safeParse(id).success) throw new CommandError(`"${id}" does not name a player.`);
  if (round !== undefined && !(Number.isInteger(round) && round > 0))
    throw new CommandError('A round is a whole number from 1.');
}

/** Stops keeping turns at the table. */
export function stopTurns(tx: Transaction): void {
  if (!tx.turn) throw new CommandError('Nobody keeps turns at this table.');
  tx.turn = undefined;
}
