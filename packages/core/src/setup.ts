import {
  TABLE_FORMAT,
  kitColorOf,
  kitColors,
  planSetup,
  playerRange,
  sidesOf,
  type PlannedStep,
  type KitColor,
  type PlanOptions,
  type Problem,
  type SetupSurface,
} from '@trayful/formats/browser';
import type { ResolvedProject } from '@trayful/formats';
import {
  BOX_WIDTH,
  deckStackId,
  groupedRows,
  MARGIN,
  newDeck,
  newPiece,
  rows,
  type Sized,
} from './table/box.js';
import { applyCommand, CommandError, type Command } from './commands/index.js';
import type { SetupSummary } from './views/protocol.js';
import { boundsOf, objectSize } from './table/layout.js';
import { pileId, pileUp } from './table/piles.js';
import { seedState } from './table/rng.js';
import { resolveSpots, SnapError } from './placement/snap.js';
import { handTarget, surfaceTarget } from './table/refs.js';
import { CENTRE, surfaceOf, surfacesOf } from './table/surfaces.js';
import {
  onTable,
  withChanges,
  type Catalog,
  type Piece,
  type TableObject,
  type TableState,
} from './table/state.js';

export interface CreateTableOptions {
  name: string;
  /**
   * Starts the table's random generator. Core never picks one itself (it is
   * deterministic), so whoever makes the table passes a fresh one in.
   */
  seed: number;
  /**
   * Setup to start from, by name. Default: the manifest's `setup`. `false` starts
   * with everything laid out in rows, straight out of the box.
   */
  setup?: string | false;
  /** Players to set up for, with a setup that takes a count. Default: the least it is for. */
  players?: number;
  /** Seats someone sits at, which stay in play before any free one. */
  taken?: ReadonlySet<string>;
}

/**
 * How to make a table, besides its name: what Start over and a new table may be asked
 * for. Without a seed, the server picks a fresh one.
 */
export type NewTableOptions = Omit<CreateTableOptions, 'name' | 'taken' | 'seed'> & {
  seed?: number;
};

export class SetupError extends Error {}

/**
 * Creates a table: every component from the inventory comes out of the box,
 * decks as face-down stacks, the copies of other stackable components in a pile
 * of their own, and everything else in rows, and then the setup (if any)
 * arranges it. Components the setup does not use wait below it.
 */
export function createTable(project: ResolvedProject, options: CreateTableOptions): TableState {
  const { seed } = options;
  const name = options.setup === undefined ? project.manifest.setup : options.setup || undefined;
  if (name === undefined) {
    const state = outOfTheBox(project, options.name, seed, { pile: true });
    return options.setup === false ? { ...state, setup: false } : state;
  }
  if (!project.setups[name]) {
    const known = Object.keys(project.setups);
    throw new SetupError(
      `Unknown setup "${name}". ${known.length ? `Known setups: ${known.join(', ')}.` : 'The project has no setups.'}`,
    );
  }
  // A setup places loose copies, so they only pile up once it has used what it needs.
  return applySetup(
    outOfTheBox(project, options.name, seed, { pile: false }),
    project,
    name,
    options,
  );
}

/**
 * A fresh table to replace `before`, made the way it was: from the setup it was made
 * from, unless `setup` names another, with everyone kept in their seats.
 */
export function startOver(
  before: TableState,
  project: ResolvedProject,
  { seed, setup, players }: NewTableOptions & { seed: number },
): TableState {
  const again =
    setup === undefined ? setupToRepeat(before, Object.keys(project.setups)) : { setup };
  const taken = new Set(surfacesOf(before).flatMap((s) => (s.player === undefined ? [] : [s.id])));
  const options = { name: before.table, seed, ...again, taken };
  const fresh = createTable(project, players === undefined ? options : { ...options, players });
  return keepSeats(before, fresh, project.types);
}

/**
 * The setup to make a table again with: the one it was made from, for as many
 * players, or `false` if it was laid out in rows. A table that does not say, or
 * whose setup is no longer one of the project's `setups`, names none, to start
 * over from the manifest's.
 */
export function setupToRepeat(
  table: Pick<TableState, 'setup'>,
  setups: readonly string[],
): Pick<CreateTableOptions, 'setup' | 'players'> {
  if (table.setup === false) return { setup: false };
  if (!table.setup || !setups.includes(table.setup.name)) return {};
  const { name, players } = table.setup;
  return players === undefined ? { setup: name } : { setup: name, players };
}

/** The project's setups, by id and display name, and how many players each is for. */
export function setupSummaries(project: ResolvedProject): SetupSummary[] {
  return Object.entries(project.setups).map(([id, setup]) => {
    const players = playerRange(setup);
    return { id, name: setup.name ?? id, ...(players ? { players } : {}) };
  });
}

/**
 * Every component out of the box, laid out in rows: decks as face-down stacks,
 * and with `pile`, the copies of other stackable components in one pile each.
 */
function outOfTheBox(
  project: ResolvedProject,
  name: string,
  seed: number,
  { pile }: { pile: boolean },
): TableState {
  const objects: Record<string, TableObject> = {};
  const order: string[] = [];
  let z = 0;
  const decks = new Set<string>();
  for (const spec of project.components) {
    const type = project.types[spec.type]!;
    if (spec.deck) {
      if (decks.has(spec.deck)) continue;
      decks.add(spec.deck);
      // Decks list their top card first; stacks store bottom to top.
      const ids = [...project.decks[spec.deck]!].reverse();
      const stack = newDeck(spec.deck, ids, z++);
      for (const id of ids) {
        const member = project.components.find((c) => c.id === id)!;
        objects[id] = newPiece(member, project.types[member.type]!, 'down', stack.id);
      }
      objects[stack.id] = stack;
      order.push(stack.id);
      continue;
    }
    objects[spec.id] = { ...newPiece(spec, type, 'up'), z: z++ };
    order.push(spec.id);
  }
  const top = pile ? pileUp(objects, project, order) : order;
  const state: TableState = {
    format: TABLE_FORMAT,
    table: name,
    seed,
    rng: seedState(seed),
    objects,
  };
  const sized = top.map((id) => ({ id, size: objectSize(state, project.types, objects[id]!) }));
  for (const [id, pos] of groupedRows(byKit(sized, kitsOf(project)), [0, 0], BOX_WIDTH)) {
    objects[id] = { ...objects[id]!, pos };
  }
  return state;
}

/**
 * Runs a setup's steps on a table fresh out of the box, planned for the number of
 * players. Each step goes through the same commands people and agents use, so
 * snapping and dealing behave the same. The table records the setup it was made from.
 */
function applySetup(
  initial: TableState,
  project: ResolvedProject,
  name: string,
  options: PlanOptions = {},
): TableState {
  const setup = project.setups[name];
  if (!setup) throw new SetupError(`Unknown setup "${name}".`);
  const plan = planSetup(setup, options);
  const [problem] = plan.problems;
  if (problem) throw new SetupError(`Setup "${name}"${stepOf(problem)}: ${problem.message}`);
  const runner = new SetupRunner(initial, project.types, {
    colors: kitColors(project.manifest),
    of: kitsOf(project),
  });
  for (const { id, ...fields } of plan.surfaces) {
    try {
      runner.addSurface(id, fields);
    } catch (error) {
      if (error instanceof CommandError)
        throw new SetupError(`Setup "${name}", surface "${id}": ${error.message}`);
      throw error;
    }
  }
  for (const { step, index } of plan.steps) {
    try {
      runner.run(step);
    } catch (error) {
      if (
        error instanceof CommandError ||
        error instanceof SnapError ||
        error instanceof SetupError
      )
        throw new SetupError(`Setup "${name}", step ${index + 1}: ${error.message}`);
      throw error;
    }
  }
  const players = plan.players === undefined ? {} : { players: plan.players };
  return { ...tidyLeftovers(runner.state, project, runner.used), setup: { name, ...players } };
}

/** Where in the setup's steps a problem is, as `, step 3`, or nothing. */
function stepOf({ path }: Problem): string {
  return path[0] === 'steps' ? `, step ${Number(path[1]) + 1}` : '';
}

/**
 * Seats the players who sat at seats of `before` at the seats of the same id on a
 * fresh table, so starting over keeps everyone where they sat. Each picks up the
 * cards the setup dealt to their seat, as if they had just sat down.
 */
export function keepSeats(before: TableState, fresh: TableState, catalog: Catalog): TableState {
  const sitting = new Map(
    surfacesOf(before)
      .filter((s) => s.player !== undefined)
      .map((s) => [s.id, s.player!]),
  );
  let state = fresh;
  for (const seat of surfacesOf(fresh)) {
    const player = sitting.get(seat.id);
    if (seat.seat && player !== undefined) {
      state = applyCommand(state, { type: 'sit', surface: seat.id, player }, catalog);
    }
  }
  return state;
}

/** Runs setup steps one after another, keeping track of the objects they put in place. */
class SetupRunner {
  /** Objects a step placed, or brought onto the table, such as dealt cards. */
  readonly used = new Set<string>();

  constructor(
    public state: TableState,
    private readonly catalog: Catalog,
    private readonly kits: Kits,
  ) {}

  addSurface(id: string, fields: Omit<SetupSurface, 'id'>): void {
    this.command({ type: 'addSurface', id, ...fields });
  }

  run(step: PlannedStep): void {
    const before = this.idsOnTable();
    if ('place' in step) this.place(step);
    else if ('deal' in step) this.deal(step.deal);
    else this.command({ type: 'shuffle', id: this.deckId(step.shuffle) });
    for (const id of this.idsOnTable()) if (!before.has(id)) this.used.add(id);
  }

  private deal({
    from,
    to,
    count,
    face,
    surface,
    round,
  }: Extract<PlannedStep, { deal: unknown }>['deal']): void {
    const deck = this.deckId(from);
    if (round) {
      this.command({ type: 'deal', from: deck, to: round, count, face });
      return;
    }
    const where = on(to, surface);
    const spots =
      typeof to === 'string' && !surfaceTarget(to) && handTarget(to) === undefined
        ? resolveSpots(this.state, this.catalog, to)
        : [];
    if (spots.length <= 1) {
      this.command({ type: 'draw', from: deck, count, to, face, ...where });
      return;
    }
    // Dealing to a whole snap target puts one card on each of its first spots.
    if (count > spots.length) {
      throw new SetupError(
        `"${to as string}" has ${spots.length} spots; cannot deal ${count} cards.`,
      );
    }
    const places = spots.slice(0, count).map((s) => s.ref);
    this.command({ type: 'deal', from: deck, to: places, face });
  }

  private place(step: Extract<PlannedStep, { place: unknown }>): void {
    const ids = this.placeIds(step.place);
    // Setups arrange boards too, so locks only apply again once they are placed.
    const locked = ids.filter((id) => this.state.objects[id]!.locked);
    for (const id of locked) this.edit(id, { locked: undefined });

    // Lay the pieces out in a row centred on the first, then move the row into place.
    const sized = ids.map((id) => ({
      id,
      size: objectSize(this.state, this.catalog, this.state.objects[id]!),
    }));
    const first = sized[0]!.size;
    for (const [id, pos] of rows(sized, [-first[0] / 2, -first[1] / 2], Infinity)) {
      this.edit(id, { pos, snap: undefined });
    }
    this.command({ type: 'move', ids, to: step.at, ...on(step.at, step.surface) });

    for (const id of ids) {
      // Set directly: a setup may lay out at an angle what players cannot turn.
      if (step.rot !== undefined) this.edit(id, { rot: step.rot });
      if (step.face) this.setFace(this.state.objects[id]!, step.face);
      if (step.shuffle) this.command({ type: 'shuffle', id });
    }
    for (const id of step.lock ? ids : locked) this.edit(id, { locked: true });
    for (const id of ids) this.used.add(id);
  }

  private command(command: Command): void {
    this.state = applyCommand(this.state, command, this.catalog);
  }

  /** Changes an object directly, for what setups may do that commands may not. */
  private edit(id: string, changes: Partial<TableObject>): void {
    const next = withChanges(this.state.objects[id]!, changes);
    this.state = { ...this.state, objects: { ...this.state.objects, [id]: next } };
  }

  private idsOnTable(): Set<string> {
    return new Set(
      Object.values(this.state.objects)
        .filter(onTable)
        .map((o) => o.id),
    );
  }

  private deckId(name: string): string {
    const id = deckStackId(name);
    if (this.state.objects[id]?.kind !== 'stack') {
      throw new SetupError(`Deck "${name}" is not on the table any more.`);
    }
    return id;
  }

  /** The table objects a `place` reference names, taking single cards out of their decks. */
  private placeIds(ref: Extract<PlannedStep, { place: unknown }>['place']): string[] {
    if (typeof ref !== 'string')
      return 'kit' in ref ? this.kitIds(ref.kit) : [this.deckId(ref.deck)];
    const object = this.state.objects[ref];
    if (object) {
      if (object.kind === 'piece' && object.parent) {
        this.command({ type: 'take', id: ref, to: this.state.objects[object.parent]!.pos });
      }
      return [ref];
    }
    const loose = Object.values(this.state.objects)
      .filter((o): o is Piece => o.kind === 'piece' && !o.parent)
      .sort((a, b) => a.z - b.z);
    // Every piece of a component, or else those whose ids start with it, such as `worker.red`.
    let found = loose.filter((o) => o.type === ref);
    if (found.length === 0) found = loose.filter((o) => o.id.startsWith(`${ref}.`));
    if (found.length === 0) throw new SetupError(`No "${ref}" left to place.`);
    return found.map((o) => o.id);
  }

  /** The loose pieces of a player's kit that no step has placed yet. */
  private kitIds(name: string): string[] {
    const color = kitColorOf(name, this.kits.colors);
    if (color === undefined) throw new SetupError(`"${name}" is not a player colour.`);
    const found = Object.values(this.state.objects)
      .filter((o) => o.kind === 'piece' && !o.parent && !this.used.has(o.id))
      .filter((o) => this.kits.of.get(o.id) === color)
      .sort((a, b) => a.z - b.z);
    if (found.length === 0) throw new SetupError(`Nothing of the ${color} kit is left to place.`);
    return found.map((o) => o.id);
  }

  private setFace(object: TableObject, face: 'up' | 'down'): void {
    const pieces = object.kind === 'stack' ? object.items : [object.id];
    for (const id of pieces) {
      const piece = this.state.objects[id] as Piece;
      if (piece.face === face) continue;
      const type = this.catalog[piece.type];
      if (!type || sidesOf(type) !== 2) {
        throw new SetupError(`"${piece.id}" has only one side.`);
      }
      this.edit(id, { face });
    }
  }
}

/**
 * The surface a step names for its position, which only goes with a position: a
 * place named by a string says its own surface.
 */
function on(target: [number, number] | string, surface: string | undefined): { surface?: string } {
  if (surface === undefined) return {};
  if (typeof target === 'string')
    throw new SetupError(`"surface" goes with an [x, y] position, not with "${target}".`);
  return { surface };
}

/**
 * Piles up the copies the setup did not use, and moves everything it did not use
 * into rows below the setup's layout on the Centre.
 */
function tidyLeftovers(
  state: TableState,
  project: ResolvedProject,
  used: ReadonlySet<string>,
): TableState {
  const top = Object.values(state.objects).filter((o) => onTable(o) && surfaceOf(o) === CENTRE);
  const placed = top.filter((o) => used.has(o.id));
  const objects = { ...state.objects };
  const unused = top.filter((o) => !used.has(o.id)).sort((a, b) => a.z - b.z);
  const leftover = pileUp(
    objects,
    project,
    unused.map((o) => o.id),
  );
  if (leftover.length === 0) return { ...state, objects };
  const tidied = { ...state, objects };
  const sized = leftover.map((id) => ({
    id,
    size: objectSize(tidied, project.types, objects[id]!),
  }));
  const box = placed.length ? boundsOf(state, project.types, placed) : undefined;
  const origin: [number, number] = box ? [box.x0, box.y1 + MARGIN] : [0, 0];
  const width = box ? Math.max(BOX_WIDTH, box.x1 - box.x0) : BOX_WIDTH;
  for (const [id, pos] of groupedRows(byKit(sized, kitsOf(project)), origin, width)) {
    const next = { ...objects[id]!, pos };
    delete next.snap;
    objects[id] = next;
  }
  return tidied;
}

/** The player colours, and the colour of the kit each component is part of. */
interface Kits {
  colors: KitColor[];
  of: ReadonlyMap<string, string>;
}

/** The colour of the kit each component, and each pile of a kit's copies, is part of. */
function kitsOf(project: ResolvedProject): ReadonlyMap<string, string> {
  return new Map(
    project.components.flatMap((c) =>
      c.kit
        ? [
            [c.id, c.kit],
            [pileId(c), c.kit],
          ]
        : [],
    ),
  );
}

/** Objects outside any kit, then each kit's, in the order their colours first come. */
function byKit(items: Sized[], kits: ReadonlyMap<string, string>): Sized[][] {
  const groups = new Map<string, Sized[]>([['', []]]);
  for (const item of items) {
    const kit = kits.get(item.id) ?? '';
    const group = groups.get(kit) ?? [];
    group.push(item);
    groups.set(kit, group);
  }
  return [...groups.values()];
}
