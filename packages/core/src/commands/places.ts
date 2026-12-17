// Where things go: a command's target read into places on the table, in a hand or
// in snap spots, checked against what the spots accept and what is already there.
import { holdsMany, takesMarks, type Vec2 } from '@trayful/formats/browser';
import { roomIn, roomOn } from '../placement/room.js';
import {
  accepts,
  occupants,
  resolveSpots,
  rowEnd,
  SnapError,
  type SnapSpot,
} from '../placement/snap.js';
import { parseTarget, type Target } from '../table/refs.js';
import { sizeOf, type Piece, type TableObject } from '../table/state.js';
import { CENTRE, surfaceOf } from '../table/surfaces.js';
import { checkPlayer, CommandError, type Transaction } from './transaction.js';

/** Where pieces land: a table position (with a spot's rotation and reference), or a hand. */
export interface Place {
  pos: Vec2;
  /** The surface `pos` is on. */
  surface: string;
  rot?: number;
  snap?: string;
  hand?: string;
  /** A pile or group spot, which takes more pieces when something already lies there. */
  shared?: boolean;
}

/**
 * Resolves a snap target, checking that every given object may go there and
 * that nothing is being put onto itself.
 */
export function targetSpots(
  tx: Transaction,
  ref: string,
  objects: TableObject[],
  moving: ReadonlySet<string>,
): SnapSpot[] {
  const spots = spotsNamed(tx, ref);
  const first = spots[0]!;
  if (moving.has(first.owner)) throw new CommandError(`Cannot put "${first.owner}" onto itself.`);
  if (takesMarks(first.mode)) {
    throw new CommandError(
      `"${first.owner}/${first.target}" takes ${first.mode === 'stamp' ? 'stamps' : 'text'}, not pieces; use "mark".`,
    );
  }
  for (const piece of objects.flatMap((o) => tx.piecesOf(o))) {
    const type = tx.typeOf(piece);
    if (!accepts(first, type)) {
      throw new CommandError(
        `"${first.owner}/${first.target}" only accepts ${first.accepts!.join(', ')}, not ${type.id} ("${piece.id}").`,
      );
    }
  }
  return spots;
}

/** The spots a snap target names, as `resolveSpots` finds them, failing as a command. */
export function spotsNamed(tx: Transaction, ref: string): SnapSpot[] {
  try {
    return resolveSpots(tx.current(), tx.catalog, ref);
  } catch (error) {
    if (error instanceof SnapError) throw new CommandError(error.message);
    throw error;
  }
}

/** Whether nothing lies in a spot, apart from the objects in `ignore`. */
export function isFree(
  tx: Transaction,
  ref: string,
  ignore: ReadonlySet<string> = new Set(),
): boolean {
  return occupants(tx.current(), ref).every((o) => ignore.has(o.id));
}

/**
 * The places a target names, for pieces about to land there: a position, one
 * spot, or every spot of a snap target (its centre, for a free area).
 */
export function placesFor(
  tx: Transaction,
  target: Target,
  pieces: Piece[],
  surface?: string,
): Place[] {
  const parsed = parseTarget(target);
  if (!parsed) throw new CommandError('A position must be an [x, y] pair.');
  if (typeof target === 'string' && surface !== undefined) {
    throw new CommandError(
      `"${target}" already says where things go; give "surface" only with a position.`,
    );
  }
  switch (parsed.kind) {
    case 'position':
      return [{ pos: parsed.pos, surface: tx.surface(surface ?? CENTRE) }];
    case 'hand':
      return [{ pos: [0, 0], surface: CENTRE, hand: checkPlayer(parsed.player) }];
    case 'surface':
      return [{ pos: roomFor(tx, parsed.surface, pieces), surface: parsed.surface }];
    case 'spot':
      return targetSpots(tx, parsed.ref, pieces, new Set()).map((s) => ({
        pos: landing(tx, s, pieces),
        surface: surfaceOf(tx.get(s.owner)),
        rot: s.area ? undefined : s.rot,
        snap: s.ref,
        shared: holdsMany(s.mode),
      }));
  }
}

/** Free room on a surface for pieces about to land there together. */
function roomFor(tx: Transaction, surface: string, pieces: Piece[]): Vec2 {
  return roomOn(tx.current(), tx.catalog, tx.surface(surface), {
    size: roomNeeded(tx, pieces),
    ignore: new Set(pieces.map((p) => p.id)),
  });
}

/** Where pieces land in a spot: after the end of a row, in free room in an area, or on the spot. */
function landing(tx: Transaction, spot: SnapSpot, pieces: Piece[]): Vec2 {
  if (spot.mode === 'row') return rowEnd(spot);
  if (spot.mode !== 'free') return spot.pos;
  return roomIn(tx.current(), tx.catalog, spot, {
    size: roomNeeded(tx, pieces),
    ignore: new Set(pieces.map((p) => p.id)),
  });
}

/** The room the largest of some pieces needs. */
function roomNeeded(tx: Transaction, pieces: Piece[]): Vec2 {
  const sizes = pieces.map((p) => sizeOf(tx.typeOf(p)));
  return [Math.max(0, ...sizes.map((s) => s[0])), Math.max(0, ...sizes.map((s) => s[1]))];
}

/**
 * One place for pieces that land together: a position, a spot, or a snap
 * target's first free spot (or its first pile or group, when every spot is taken).
 */
export function placeFor(
  tx: Transaction,
  target: Target,
  pieces: Piece[],
  surface?: string,
): Place {
  const places = placesFor(tx, target, pieces, surface);
  if (places.length === 1) return places[0]!;
  const free = places.find((p) => p.snap && (isFree(tx, p.snap) || p.shared));
  if (!free) throw new CommandError(`Every spot of "${String(target)}" is taken.`);
  return free;
}
