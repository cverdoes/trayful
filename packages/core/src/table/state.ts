import {
  byCodeUnit,
  TABLE_FORMAT,
  TableFile,
  flattenIssues,
  formatPath,
  type ComponentType,
  type PieceObject,
  type StackObject,
  CENTRE,
  type Surface,
  type TableSetup,
  type TableTurn,
  type Vec2,
} from '@trayful/formats/browser';
import { snapOwner } from './refs.js';

/**
 * A piece on the table. Read-only: undo finds what a step changed by comparing objects
 * by identity, so a change is always a new object (see `withChanges`), never an edit.
 */
export type Piece = Readonly<PieceObject>;
/** A stack of pieces, bottom to top; read-only for the same reason as `Piece`. */
export type Stack = Readonly<Omit<StackObject, 'items'>> & { readonly items: readonly string[] };
export type TableObject = Piece | Stack;

/**
 * What lies on a table and how it is set out: everything a table holds but its random
 * generator. Code that only reads a table asks for this, so a player's view will do.
 */
export interface TableContents {
  format: typeof TABLE_FORMAT;
  table: string;
  /** The setup the table was made from, or `false` for none; see `TableFile`. */
  setup?: TableSetup | false;
  /** The surfaces besides the Centre, and the Centre when renamed; see `surfacesOf`. */
  surfaces?: readonly Readonly<Surface>[];
  /** Whose turn it is, once someone keeps turns; only a reminder, never a rule. */
  turn?: Readonly<TableTurn>;
  objects: Readonly<Record<string, TableObject>>;
}

/** The in-memory table: the saved file's data, with objects keyed by id. */
export interface TableState extends TableContents {
  seed: number;
  /** The random generator's state, which predicts every shuffle; never shown to a player. */
  rng: number;
}

/**
 * Where a piece is: lying on the table, or held in a stack, a player's hand or a bag.
 * The file keeps this as three fields, `parent`, `hand` and `bag`, of which a piece
 * has at most one (`checkIntegrity` refuses a table where one has two); code that asks
 * where a piece is goes through `whereIs`, so every place is handled by name.
 */
export type Whereabouts =
  | { readonly in: 'table' }
  | { readonly in: 'stack'; readonly stack: string }
  | { readonly in: 'hand'; readonly player: string }
  | { readonly in: 'bag'; readonly bag: string };

export function whereIs(piece: Piece): Whereabouts {
  if (piece.parent !== undefined) return { in: 'stack', stack: piece.parent };
  if (piece.hand !== undefined) return { in: 'hand', player: piece.hand };
  if (piece.bag !== undefined) return { in: 'bag', bag: piece.bag };
  return { in: 'table' };
}

/** The piece with this id, or undefined when there is none or it is a stack. */
export function pieceAt(state: Pick<TableContents, 'objects'>, id: string): Piece | undefined {
  const object = state.objects[id];
  return object?.kind === 'piece' ? object : undefined;
}

/**
 * The pieces a stack holds, bottom to top. A stack lists only pieces, and
 * `checkIntegrity` holds every table to that, so a stack that lists anything else is
 * a bug in Trayful, not in the table, and throws.
 */
export function itemsOf(state: Pick<TableContents, 'objects'>, stack: Stack): Piece[] {
  return stack.items.map((id) => {
    const piece = pieceAt(state, id);
    if (!piece) throw new Error(`Stack "${stack.id}" lists "${id}", which is not a piece.`);
    return piece;
  });
}

/** The pieces an object is made of: itself, or a stack's pieces from the bottom up. */
export function piecesOf(state: Pick<TableContents, 'objects'>, object: TableObject): Piece[] {
  return object.kind === 'stack' ? itemsOf(state, object) : [object];
}

/** Whether an object lies directly on the table: not inside a stack, a player's hand or a bag. */
export function onTable(object: TableObject): boolean {
  return object.kind === 'stack' || whereIs(object).in === 'table';
}

/** How many pieces each bag holds, by the bag's `owner/target`. */
export function bagCounts(state: TableContents): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const object of Object.values(state.objects)) {
    if (object.kind === 'piece' && object.bag) counts[object.bag] = (counts[object.bag] ?? 0) + 1;
  }
  return counts;
}

/** The pieces in a player's hand, in the order they were picked up. */
export function handOf(state: TableContents, player: string): Piece[] {
  return Object.values(state.objects)
    .filter((o): o is Piece => o.kind === 'piece' && o.hand === player)
    .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
}

/** How many pieces each player holds in their hand. */
export function handCounts(state: TableContents): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const object of Object.values(state.objects)) {
    if (object.kind === 'piece' && object.hand)
      counts[object.hand] = (counts[object.hand] ?? 0) + 1;
  }
  return counts;
}

/** The components the engine works with, by id. */
export type Catalog = Readonly<Record<string, ComponentType>>;

/** `[width, height]` of a type in millimetres. */
export function sizeOf(type: Pick<ComponentType, 'size'>): Vec2 {
  return typeof type.size === 'number' ? [type.size, type.size] : type.size;
}

// ---------------------------------------------------------------------------
// Saving and loading
// ---------------------------------------------------------------------------

/** Converts a table to its file form, with objects sorted by id for clean diffs. */
export function toTableFile(state: TableState): TableFile {
  return {
    format: state.format,
    table: state.table,
    seed: state.seed,
    rng: state.rng,
    ...(state.setup === undefined ? {} : { setup: state.setup }),
    ...(state.surfaces?.length ? { surfaces: [...state.surfaces] } : {}),
    ...(state.turn ? { turn: state.turn } : {}),
    objects: Object.values(state.objects)
      .sort((a, b) => byCodeUnit(a.id, b.id))
      .map((o) => (o.kind === 'stack' ? { ...o, items: [...o.items] } : o)),
  };
}

export class TableFileError extends Error {}

/** Reads a table file's data, checking both its shape and that its references agree. */
export function fromTableFile(data: unknown): TableState {
  const result = TableFile.safeParse(data);
  if (!result.success) {
    const problems = flattenIssues(result.error.issues).map(
      (i) => `${formatPath(i.path) || '(root)'}: ${i.message}`,
    );
    throw new TableFileError(`Invalid table file:\n  ${problems.join('\n  ')}`);
  }
  const objects: Record<string, TableObject> = {};
  for (const object of result.data.objects) {
    if (objects[object.id]) throw new TableFileError(`Duplicate object id "${object.id}".`);
    objects[object.id] = object;
  }
  const { surfaces, ...rest } = result.data;
  const state: TableState = { ...rest, ...(surfaces?.length ? { surfaces } : {}), objects };
  const problems = checkIntegrity(state);
  if (problems.length > 0)
    throw new TableFileError(`Inconsistent table file:\n  ${problems.join('\n  ')}`);
  return state;
}

/** Problems with stack membership; an empty list means the table is consistent. */
export function checkIntegrity(state: TableContents): string[] {
  const problems: string[] = [];
  /** The stack each piece was first seen in, to catch pieces listed by two. */
  const seen = new Map<string, string>();
  for (const object of Object.values(state.objects)) {
    if (object.kind === 'stack') problems.push(...stackProblems(state, object, seen));
    else {
      const problem = pieceProblem(state, object);
      if (problem) problems.push(problem);
    }
  }
  problems.push(...surfaceProblems(state));
  return problems;
}

/** A stack must hold pieces that name it as their parent, and share none with another stack. */
function stackProblems(state: TableContents, stack: Stack, seen: Map<string, string>): string[] {
  const problems: string[] = [];
  if (stack.items.length === 0) problems.push(`Stack "${stack.id}" is empty.`);
  for (const id of stack.items) {
    const item = state.objects[id];
    if (item?.kind !== 'piece') problems.push(`Stack "${stack.id}" lists unknown piece "${id}".`);
    else if (item.parent !== stack.id)
      problems.push(
        `Piece "${id}" is in stack "${stack.id}" but its parent is "${item.parent ?? 'none'}".`,
      );
    if (seen.has(id))
      problems.push(`Piece "${id}" is in both "${seen.get(id)}" and "${stack.id}".`);
    seen.set(id, stack.id);
  }
  return problems;
}

/** A piece's stack must list it, and a piece is in at most one of a stack, a hand and a bag. */
function pieceProblem(state: TableContents, piece: Piece): string | undefined {
  if (piece.bag && (piece.parent || piece.hand))
    return `Piece "${piece.id}" cannot be in a bag and in a stack or hand at once.`;
  if (!piece.parent) return undefined;
  if (piece.hand) return `Piece "${piece.id}" cannot be both in a stack and in a hand.`;
  const parent = state.objects[piece.parent];
  if (parent?.kind === 'stack' && parent.items.includes(piece.id)) return undefined;
  return `Piece "${piece.id}" names "${piece.parent}" as its stack, but that stack does not hold it.`;
}

/** Problems with a table's surfaces and with what lies on them. */
function surfaceProblems(state: TableContents): string[] {
  const problems: string[] = [];
  const ids = new Set<string>([CENTRE]);
  (state.surfaces ?? []).forEach((surface, i) => {
    if (i > 0 && ids.has(surface.id)) problems.push(`Surface "${surface.id}" is listed twice.`);
    if (surface.id === CENTRE && i > 0) problems.push('The Centre must come first.');
    if (surface.id === CENTRE && (surface.seat || surface.player))
      problems.push('The Centre cannot be a seat.');
    if (surface.player && !surface.seat)
      problems.push(`"${surface.player}" sits at "${surface.id}", which is not a seat.`);
    ids.add(surface.id);
  });
  for (const object of Object.values(state.objects)) {
    const problem = objectSurfaceProblem(state, object, ids);
    if (problem) problems.push(problem);
  }
  return problems;
}

/** An object lies on a known surface only while on the table, and on the surface of what it sits on. */
function objectSurfaceProblem(
  state: TableContents,
  object: TableObject,
  surfaces: ReadonlySet<string>,
): string | undefined {
  const lying = onTable(object);
  const host = object.snap && lying ? state.objects[snapOwner(object.snap)] : undefined;
  if (host && (host.surface ?? CENTRE) !== (object.surface ?? CENTRE))
    return `"${object.id}" sits on "${host.id}" but lies on another surface.`;
  if (object.surface === undefined) return undefined;
  if (!lying) return `"${object.id}" is not on the table, so it lies on no surface.`;
  if (object.surface === CENTRE) return `"${object.id}" names the Centre; leave "surface" out.`;
  if (!surfaces.has(object.surface))
    return `"${object.id}" lies on unknown surface "${object.surface}".`;
  return undefined;
}

/**
 * Takes an object off a table, in place. `no-dynamic-delete` asks for a `Map` instead of
 * deleting keys from a plain object, but that doesn't suit tables: they keep their objects
 * in a plain record keyed by id because the record is saved and sent as JSON. So removals
 * go through this one function rather than a `delete` scattered across core.
 */
export function removeObject(objects: Record<string, TableObject>, id: string): void {
  Reflect.deleteProperty(objects, id);
}

/**
 * `object` with `changes` applied, where a change to `undefined` removes that key. Any key
 * already `undefined` on `object` is left out too; a saved table has none.
 */
export function withChanges<T extends object>(object: T, changes: Partial<T>): T {
  const merged = Object.entries({ ...object, ...changes }).filter(([, v]) => v !== undefined);
  return Object.fromEntries(merged) as T;
}
