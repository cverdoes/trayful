import { hasSurface, type ServerMessage, type TableState } from '@trayful/core';

/** A point as a client sent it, not checked yet. */
interface Spot {
  at?: unknown;
  surface?: unknown;
}

/** A player may point this often at most; quicker points are dropped. */
const POINT_EVERY_MS = 150;

/** How far from the middle of a surface a point may be, in millimetres. */
const FARTHEST = 100_000;

/**
 * Spots players point at, for everyone at the table to see for a moment. A point is
 * not a change: it is never saved, undone or recorded, so it only needs checking.
 */
export class Pointing {
  private readonly last = new Map<string, number>();

  /** `tell` sends a message to everyone at the table. */
  constructor(private readonly tell: (message: ServerMessage) => void) {}

  /**
   * Shows everyone a player's point, unless it comes too soon after their last one.
   * Throws when the point is not a spot on a surface of the table.
   */
  point(player: string | undefined, point: Spot, state: TableState, now = Date.now()): void {
    const pointed = this.pointed(player, point, state, now);
    if (pointed) this.tell(pointed);
  }

  /** The message that shows a point, or nothing when it comes too soon. */
  private pointed(
    player: string | undefined,
    point: Spot,
    state: TableState,
    now: number,
  ): ServerMessage | undefined {
    if (!player) throw new Error('Join the table to point at something.');
    const { at, surface } = point;
    if (!isSpot(at)) throw new Error('A point needs `at`, a spot as [x, y] in millimetres.');
    if (surface !== undefined && typeof surface !== 'string')
      throw new Error("A point's `surface` is the id of a surface.");
    if (surface !== undefined && !hasSurface(state, surface))
      throw new Error(`There is no surface "${surface}".`);
    if (now - (this.last.get(player) ?? -Infinity) < POINT_EVERY_MS) return undefined;
    this.last.set(player, now);
    return { type: 'pointed', player, at: [at[0], at[1]], ...(surface ? { surface } : {}) };
  }
}

function isSpot(at: unknown): at is [number, number] {
  return (
    Array.isArray(at) &&
    at.length === 2 &&
    at.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= FARTHEST)
  );
}
