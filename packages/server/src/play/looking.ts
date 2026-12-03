import {
  lookedAt,
  type Aliases,
  type Listener,
  type Looker,
  type ServerMessage,
  type TableState,
} from '@trayful/core';

/** A look as a client asked for it, not checked yet. */
interface LookRequest {
  id?: unknown;
  top?: unknown;
}

/** A player's message about looking: start one, or be done. */
type LookMessage = ({ type: 'look' } & LookRequest) | { type: 'stop-looking' };

/** What one player is looking through: the pile, and the pieces of it they may see. */
interface Look {
  pile: string;
  ids: readonly string[];
  top?: number;
}

/**
 * Piles players are looking through in private. A look is not a change to the table:
 * the server keeps which pieces a player may see, chosen when they start, and sends
 * their faces to that player alone. It ends when they are done or leave, or when the
 * pile is shuffled, the table replaced, or the pile holds none of those pieces any more.
 */
export class Looking {
  private readonly looks = new Map<string, Look>();

  /** `listeners` are the table's: who is watching, by the player each shows the table to. */
  constructor(private readonly listeners: ReadonlyMap<(m: ServerMessage) => void, unknown>) {}

  /** Starts or ends a player's look, as their message asks. */
  handle(
    player: string | undefined,
    message: LookMessage,
    state: TableState,
    aliases: Aliases,
  ): void {
    if (message.type === 'look') this.start(player, message, state, aliases);
    else this.stop(player);
  }

  /** Starts a player looking through a pile. Throws when it is no pile, or `top` is not a count. */
  start(
    player: string | undefined,
    request: LookRequest,
    state: TableState,
    aliases: Aliases,
  ): void {
    if (!player) throw new Error('Join the table to look through a pile.');
    const { id, top } = request;
    const pile = typeof id === 'string' ? state.objects[id] : undefined;
    if (pile?.kind !== 'stack') throw new Error('Name the pile to look through by its id.');
    if (top !== undefined && !(Number.isInteger(top) && (top as number) >= 1))
      throw new Error('`top` must be a whole number of at least 1.');
    const ids = top === undefined ? pile.items : pile.items.slice(-(top as number));
    this.looks.set(player, {
      pile: pile.id,
      ids,
      ...(top === undefined ? {} : { top: top as number }),
    });
    this.show(player, state, aliases);
    this.tellLookers();
  }

  /** Ends a player's look, if they have one. */
  stop(player: string | undefined): void {
    if (!player || !this.looks.delete(player)) return;
    this.send(player, { type: 'looking' });
    this.tellLookers();
  }

  /** Brings every look in line with a change to the table, ending those it spoils. */
  follow(change: Parameters<Listener>[1], state: TableState, aliases: Aliases): void {
    const { command } = change;
    for (const [player, look] of this.looks) {
      const spoiled =
        command.type === 'replace' || (command.type === 'shuffle' && command.id === look.pile);
      if (spoiled) this.stop(player);
      else this.show(player, state, aliases);
    }
  }

  /** Who is looking through which pile now. */
  get lookersMessage(): ServerMessage {
    const lookers: Looker[] = [...this.looks].map(([player, { pile, top }]) => ({
      player,
      pile,
      ...(top === undefined ? {} : { top }),
    }));
    return { type: 'lookers', lookers };
  }

  get any(): boolean {
    return this.looks.size > 0;
  }

  /** Sends a player the faces they may see, or ends their look when none are left. */
  private show(player: string, state: TableState, aliases: Aliases): void {
    const look = this.looks.get(player);
    if (!look) return;
    const cards = lookedAt(state, look.pile, look.ids, aliases);
    if (!cards) {
      this.stop(player);
      return;
    }
    const top = look.top === undefined ? {} : { top: look.top };
    this.send(player, { type: 'looking', look: { pile: look.pile, ...top, cards } });
  }

  private send(player: string, message: ServerMessage): void {
    for (const [listener, viewer] of this.listeners) if (viewer === player) listener(message);
  }

  private tellLookers(): void {
    const message = this.lookersMessage;
    for (const listener of this.listeners.keys()) listener(message);
  }
}
