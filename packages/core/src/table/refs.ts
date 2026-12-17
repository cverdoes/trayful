// The names that point somewhere at a table, as commands, views and files spell them:
// a spot `owner/target/index` or drop area `owner/target`, a player's hand
// `hand:<player>`, free room on a surface `surface:<id>`, or an `[x, y]` position. Each
// spelling is read and written here and nowhere else.
import { Slug, type Vec2 } from '@trayful/formats/browser';

/**
 * Where something goes: an `[x, y]` position in millimetres, a snap target such
 * as `main-board/market/2` (one spot) or `main-board/market` (the target's spots,
 * filled in order, or its free area), a player's private hand as `hand:<player>`, or
 * somewhere free on a surface as `surface:<id>`.
 */
export type Target = Vec2 | string;

/** A target read for what it names; see `parseTarget`. */
export type ParsedTarget =
  | { kind: 'position'; pos: Vec2 }
  | { kind: 'hand'; player: string }
  | { kind: 'surface'; surface: string }
  | { kind: 'spot'; ref: string };

/** What a target names, or undefined for a value that is neither a name nor an `[x, y]` pair. */
export function parseTarget(target: unknown): ParsedTarget | undefined {
  if (isVec2(target)) return { kind: 'position', pos: target };
  if (typeof target !== 'string') return undefined;
  const player = handTarget(target);
  if (player !== undefined) return { kind: 'hand', player };
  const surface = surfaceTarget(target);
  if (surface !== undefined) return { kind: 'surface', surface };
  return { kind: 'spot', ref: target };
}

export function isVec2(value: unknown): value is Vec2 {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

/** `hand:<player>` names a player's private hand as a target. */
const HAND_PREFIX = 'hand:';

/** The target for a player's private hand: `hand:<player>`. */
export function toHand(player: string): string {
  return HAND_PREFIX + player;
}

/** The player a `hand:<player>` target names, or undefined for any other target. */
export function handTarget(target: unknown): string | undefined {
  return typeof target === 'string' && target.startsWith(HAND_PREFIX)
    ? target.slice(HAND_PREFIX.length)
    : undefined;
}

/** `surface:<id>` names somewhere free on a surface as a target. */
const SURFACE_PREFIX = 'surface:';

/** The target for free room on a surface: `surface:<id>`. */
export function toSurface(surface: string): string {
  return SURFACE_PREFIX + surface;
}

/** The surface a `surface:<id>` target names, or undefined for any other target. */
export function surfaceTarget(target: unknown): string | undefined {
  return typeof target === 'string' && target.startsWith(SURFACE_PREFIX)
    ? target.slice(SURFACE_PREFIX.length)
    : undefined;
}

/** A spot `owner/target/index` or a drop area `owner/target`, in its parts. */
export interface SpotParts {
  /** The piece that declares the spot, or a type id when one piece has that type. */
  owner: string;
  target: string;
  /** The spot's number as written; left out for a whole target or area. */
  index?: string;
}

/** The parts of a spot or drop area reference, or undefined when it is not spelled as one. */
export function spotParts(ref: string): SpotParts | undefined {
  const [owner, target, index, ...rest] = ref.split('/');
  if (!owner || !target || rest.length > 0) return undefined;
  return index === undefined ? { owner, target } : { owner, target, index };
}

/** The piece id a `snap` reference belongs to: everything before the first `/`. */
export function snapOwner(snap: string): string {
  return snap.split('/', 1)[0]!;
}

/** A spot or area reference with its owner swapped for another name, such as a stand-in id. */
export function withSnapOwner(snap: string, owner: string): string {
  const slash = snap.indexOf('/');
  return slash < 0 ? owner : owner + snap.slice(slash);
}

/** Whether a value can be a player's id: lowercase letters, digits and dashes. */
export function isPlayerId(value: string): boolean {
  return Slug.safeParse(value).success;
}
