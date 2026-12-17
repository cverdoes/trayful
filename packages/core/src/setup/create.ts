// Making a table: every component out of the box, then the setup, if any, run on it;
// and starting over, which makes a fresh one with everyone kept in their seats.
import {
  TABLE_FORMAT,
  kitColors,
  planSetup,
  type PlanOptions,
  type Problem,
} from '@trayful/formats/browser';
import type { ResolvedProject } from '@trayful/formats';
import { BOX_WIDTH, groupedRows, newDeck, newPiece } from '../table/box.js';
import { applyCommand, CommandError } from '../commands/index.js';
import { objectSize } from '../table/layout.js';
import { pileUp } from '../table/piles.js';
import { seedState } from '../table/rng.js';
import { SnapError } from '../placement/snap.js';
import { surfacesOf } from '../table/surfaces.js';
import type { Catalog, TableObject, TableState } from '../table/state.js';
import { SetupError } from './error.js';
import { byKit, kitsOf, tidyLeftovers } from './leftovers.js';
import { SetupRunner } from './runner.js';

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
