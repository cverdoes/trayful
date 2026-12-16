import { backFields } from '@trayful/formats/browser';
import {
  bagCounts,
  type Catalog,
  handCounts,
  type Piece,
  type TableObject,
  type TableContents,
  type TableState,
  whereIs,
  withChanges,
} from '../table/state.js';
import type { HistoryStep, Listener } from '../engine.js';

/**
 * What one player may know about a table. Pieces in other players' hands and in
 * bags are left out (only how many each holds is shown), and face-down pieces keep
 * only the data their back shows (and none of their marks) and get a stand-in id,
 * so neither their text nor their id gives them away. The random generator's state is left out too, since it
 * predicts shuffles.
 */
export interface TableView extends TableContents {
  /** How many pieces each player holds, by player id. */
  hands: Record<string, number>;
  /** How many pieces each bag holds, by `owner/target`. */
  bags: Record<string, number>;
}

/** Hands out stand-in ids for hidden pieces, and finds the real piece behind one. */
export interface Aliases {
  alias(id: string): string;
  resolve(alias: string): string | undefined;
}

/** Stand-in ids start with this, so they cannot clash with component ids. */
export const HIDDEN_PREFIX = 'hidden-';

/** Whether a piece's identity is hidden from `viewer`. */
export function isHidden(piece: Piece, viewer: string | undefined): boolean {
  const where = whereIs(piece);
  switch (where.in) {
    case 'bag':
      return true;
    case 'hand':
      return where.player !== viewer;
    case 'stack':
    case 'table':
      return piece.face === 'down';
  }
}

/** A piece keeps its stand-in while it lies face down where others see it: on the table or in a stack. */
function keepsStandIn(piece: Piece): boolean {
  const where = whereIs(piece).in;
  return piece.face === 'down' && (where === 'table' || where === 'stack');
}

/** Whether a piece is out of a viewer's sight altogether: in a bag, or in someone else's hand. */
function outOfSight(piece: Piece, viewer: string | undefined): boolean {
  const where = whereIs(piece);
  return where.in === 'bag' || (where.in === 'hand' && where.player !== viewer);
}

/**
 * The data a face-down piece shows: only the fields its back is drawn with, which
 * everyone may see. Undefined when the back shows none.
 */
export function backData(piece: Piece, catalog: Catalog): Piece['data'] {
  const type = catalog[piece.type];
  const data = piece.data;
  if (!data || !type) return undefined;
  const shown = backFields(type).flatMap((field) =>
    data[field] === undefined ? [] : [[field, data[field]] as const],
  );
  return shown.length === 0 ? undefined : Object.fromEntries(shown);
}

export function viewFor(
  state: TableState,
  viewer: string | undefined,
  aliases: Aliases,
  catalog: Catalog,
): TableView {
  const name = (id: string): string => {
    const object = state.objects[id];
    return object?.kind === 'piece' && isHidden(object, viewer) ? aliases.alias(id) : id;
  };
  const buried = buriedPieces(state);
  const objects: Record<string, TableObject> = {};
  for (const object of Object.values(state.objects)) {
    const seen = viewObject(object, { viewer, name, catalog, buried });
    if (seen) objects[seen.id] = seen;
  }
  return { ...withoutGenerator(state), objects, ...counts(state, name) };
}

/** Who is looking, the names they know objects by, and what each component is. */
interface Viewing {
  viewer: string | undefined;
  name: (id: string) => string;
  catalog: Catalog;
  /** Pieces under the top of a closed pile, whose backs no one can see. */
  buried: ReadonlySet<string>;
}

/** Pieces under the top of a pile that is not fanned or spread out. */
function buriedPieces(state: TableState): Set<string> {
  const buried = new Set<string>();
  for (const object of Object.values(state.objects)) {
    if (object.kind !== 'stack' || (object.layout ?? 'pile') !== 'pile') continue;
    for (const id of object.items.slice(0, -1)) buried.add(id);
  }
  return buried;
}

/**
 * How one object looks to `viewer`, with hidden pieces under the stand-in ids
 * `name` gives them; undefined for a piece in someone else's hand.
 */
function viewObject(
  object: TableObject,
  { viewer, name, catalog, buried }: Viewing,
): TableObject | undefined {
  // Each branch names the object before its snap, so stand-in ids are handed out in a stable order.
  if (object.kind === 'stack') {
    const items = object.items.map(name);
    return withChanges(object, { items, snap: object.snap && renameSnap(object.snap, name) });
  }
  if (outOfSight(object, viewer)) return undefined;
  if (isHidden(object, viewer)) {
    const id = name(object.id);
    return withChanges(object, {
      id,
      data: buried.has(object.id) ? undefined : backData(object, catalog),
      marks: undefined,
      snap: object.snap && renameSnap(object.snap, name),
    });
  }
  return object.snap ? { ...object, snap: renameSnap(object.snap, name) } : object;
}

/** How many pieces each hand and bag holds, bags under the names the viewer knows their owners by. */
function counts(state: TableState, name: (id: string) => string) {
  const bags = Object.entries(bagCounts(state)).map(([bag, n]) => [renameSnap(bag, name), n]);
  return { hands: handCounts(state), bags: Object.fromEntries(bags) as Record<string, number> };
}

/** A snap reference with its owner under the name the viewer knows it by. */
function renameSnap(snap: string, name: (id: string) => string): string {
  const [owner, ...rest] = snap.split('/');
  return [name(owner!), ...rest].join('/');
}

/** Swaps stand-in ids in a message from a player back to the real ids, at any depth. */
export function resolveAliases<T>(value: T, aliases: Aliases): T {
  if (typeof value === 'string') {
    if (!value.includes(HIDDEN_PREFIX)) return value;
    const [first, ...rest] = value.split('/');
    const real = aliases.resolve(first!);
    return (real ? [real, ...rest].join('/') : value) as T;
  }
  if (Array.isArray(value)) return (value as unknown[]).map((v) => resolveAliases(v, aliases)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        resolveAliases(v, aliases),
      ]),
    ) as T;
  }
  return value;
}

/**
 * Stand-in ids for one table. A piece keeps its stand-in while it stays hidden, as
 * a face-down card you can follow with your eyes; `forget` drops stand-ins after a
 * shuffle, and `prune` drops those of pieces that came into view.
 */
export class AliasBook implements Aliases {
  private byId = new Map<string, string>();
  private byAlias = new Map<string, string>();

  constructor(private readonly random: () => string) {}

  alias(id: string): string {
    let alias = this.byId.get(id);
    if (!alias) {
      do alias = HIDDEN_PREFIX + this.random();
      while (this.byAlias.has(alias));
      this.byId.set(id, alias);
      this.byAlias.set(alias, id);
    }
    return alias;
  }

  resolve(alias: string): string | undefined {
    return this.byAlias.get(alias);
  }

  forget(ids: Iterable<string>): void {
    for (const id of ids) {
      const alias = this.byId.get(id);
      if (alias) this.byAlias.delete(alias);
      this.byId.delete(id);
    }
  }

  /** Drops every stand-in, so no hidden piece can be followed across the change. */
  clear(): void {
    this.byId.clear();
    this.byAlias.clear();
  }

  /**
   * Keeps the stand-ins in step with a change to the table. After a shuffle, a new
   * order, an undo or a whole new table nobody may follow a hidden piece by its
   * stand-in id, so those get new ones.
   *
   * Returns the pieces the change named that `actor` now knows by another name, old
   * name to new: a card they turned face up loses its stand-in, and one they turned
   * face down gets one. They know which piece they acted on, so this tells them
   * nothing new, and lets them keep it selected.
   */
  follow(
    change: Parameters<Listener>[1],
    state: TableState,
    before: TableState,
    actor?: string,
  ): Record<string, string> {
    const { command } = change;
    const named = change.kind === 'apply' && actor ? idsIn(command) : [];
    const old = this.namesOf(before, named, actor);
    if (change.kind !== 'apply' || command.type === 'replace') this.clear();
    else if (command.type === 'shuffle' || command.type === 'order') {
      const stack = state.objects[command.id];
      if (stack?.kind === 'stack') this.forget(stack.items);
    }
    this.prune(state);
    const now = this.namesOf(state, named, actor);
    return Object.fromEntries(
      [...old].flatMap(([id, name]) => {
        const renamed = now.get(id);
        return renamed && renamed !== name ? [[name, renamed]] : [];
      }),
    );
  }

  /** How `viewer` knows each of the pieces `ids` on a table: by its stand-in while hidden. */
  private namesOf(state: TableState, ids: readonly string[], viewer: string | undefined) {
    const names = new Map<string, string>();
    for (const id of ids) {
      const piece = state.objects[id];
      if (piece?.kind === 'piece') names.set(id, isHidden(piece, viewer) ? this.alias(id) : id);
    }
    return names;
  }

  /**
   * Drops stand-ins no one needs any more: of pieces that came into view, and of
   * pieces taken into a hand, which other players do not see at all. A card played
   * face down from a hand so gets a fresh stand-in, as if the hand had been mixed.
   */
  prune(state: TableState): void {
    const stale: string[] = [];
    for (const id of this.byId.keys()) {
      const piece = state.objects[id];
      if (piece?.kind !== 'piece' || !keepsStandIn(piece)) stale.push(id);
    }
    this.forget(stale);
  }
}

/**
 * The pieces of a pile a player looks through in private, bottom to top: those of `ids`
 * still in the pile, under the names the table knows them by (stand-ins for face-down
 * ones), with everything on their faces. Undefined when the pile is gone or none are left.
 */
export function lookedAt(
  state: TableState,
  pile: string,
  ids: readonly string[],
  aliases: Aliases,
): Piece[] | undefined {
  const stack = state.objects[pile];
  if (stack?.kind !== 'stack') return undefined;
  const wanted = new Set(ids);
  const cards = stack.items.flatMap((id) => {
    const piece = state.objects[id];
    if (!wanted.has(id) || piece?.kind !== 'piece') return [];
    return [{ ...piece, id: isHidden(piece, undefined) ? aliases.alias(id) : id }];
  });
  return cards.length > 0 ? cards : undefined;
}

/**
 * The whole table, every hand, bag and face-down card included, for an engine the host
 * let see everything. Only the random generator's state is left out.
 */
export function fullView(state: TableState): TableView {
  return { ...withoutGenerator(state), ...counts(state, (id) => id) };
}

/**
 * The whole table with other players' hands and the bags' contents taken out (only
 * their counts kept), for a viewer allowed to peek at face-down cards, such as an
 * agent asked to reveal.
 */
export function withoutOtherHands(state: TableState, viewer: string | undefined): TableView {
  const objects = Object.fromEntries(
    Object.entries(state.objects).filter(([, o]) => !(o.kind === 'piece' && outOfSight(o, viewer))),
  );
  return { ...withoutGenerator(state), objects, ...counts(state, (id) => id) };
}

/** A table without its random generator's seed and state, which predict every shuffle. */
function withoutGenerator({ seed: _seed, rng: _rng, ...rest }: TableState) {
  return rest;
}

/** The objects a command names by id, such as the pieces it flips or moves. */
function idsIn(command: HistoryStep): readonly string[] {
  if ('ids' in command) return command.ids;
  if ('id' in command) return [command.id];
  return [];
}
