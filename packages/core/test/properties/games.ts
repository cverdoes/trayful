// Random games for the property tests: one of the example projects, set up with a
// random seed, then a list of random moves. A move is only numbers; it becomes a
// command by picking from the table as it is when the move is made, so most moves
// name real pieces, spots and players, and some are refused, as a person's would be.
import {
  isStackable,
  loadProject,
  rotationStep,
  sidesOf,
  takesMarks,
  valuesOf,
  type ComponentType,
  type ResolvedProject,
} from '@trayful/formats';
import * as fc from 'fast-check';
import type { Command } from '../../src/commands/index.js';
import type { Target } from '../../src/table/refs.js';
import { markBoxes } from '../../src/commands/marks.js';
import { allSpots } from '../../src/placement/snap.js';
import { createTable, SetupError } from '../../src/setup/index.js';
import { CENTRE, surfacesOf } from '../../src/table/surfaces.js';
import {
  bagCounts,
  onTable,
  type Catalog,
  type Piece,
  type TableState,
} from '../../src/table/state.js';
import { examplePath } from '../paths.js';

/** The example projects the games are played with: cards and hands, dice and coins, sheets to mark. */
const EXAMPLES = ['harvest-moon', 'piecepack', 'roll-and-write'] as const;
type Example = (typeof EXAMPLES)[number];

/** The players who make moves; a move by nobody is the table's own, as a setup's is. */
export const PLAYERS = ['alice', 'bob'] as const;

/** Loads the example projects once, for every game. */
export async function loadExamples(): Promise<Record<Example, ResolvedProject>> {
  const entries = await Promise.all(
    EXAMPLES.map(async (name) => {
      const { project } = await loadProject(examplePath(name));
      if (!project) throw new Error(`The example "${name}" did not load.`);
      return [name, project] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<Example, ResolvedProject>;
}

/** A move, as numbers that pick what it does from the table at the time. */
export interface Move {
  /** Which kind of command. */
  kind: number;
  /** Which objects, spots or surfaces, as indexes into what the table has. */
  picks: number[];
  /** A point on the table, or an offset. */
  at: [number, number];
  /** How many: cards to draw, steps to turn, a value to set. */
  count: number;
  /** Who makes the move: one of `PLAYERS`, or nobody. */
  who: number;
  flag: boolean;
}

const moveArb: fc.Arbitrary<Move> = fc.record({
  kind: fc.nat(),
  picks: fc.array(fc.nat(), { minLength: 1, maxLength: 4 }),
  at: fc.tuple(fc.integer({ min: -300, max: 1500 }), fc.integer({ min: -300, max: 1000 })),
  count: fc.integer({ min: 0, max: 6 }),
  who: fc.nat(),
  flag: fc.boolean(),
});

/** A game: which example, how its table is set up, and the moves made on it. */
export interface Game {
  example: Example;
  seed: number;
  /** Whether to start from the project's setup, or straight out of the box. */
  setup: boolean;
  players: number;
  moves: Move[];
}

export const gameArb: fc.Arbitrary<Game> = fc.record({
  example: fc.constantFrom(...EXAMPLES),
  seed: fc.nat(),
  setup: fc.boolean(),
  players: fc.integer({ min: 1, max: 4 }),
  moves: fc.array(moveArb, { minLength: 5, maxLength: 40, size: 'max' }),
});

/** The table a game starts from. */
export function startOf(game: Game, project: ResolvedProject): TableState {
  const options = { name: 'property', seed: game.seed, players: game.players };
  if (!game.setup) return createTable(project, { ...options, setup: false });
  try {
    return createTable(project, options);
  } catch (err) {
    // A setup for more players than this game has is refused; play from the box instead.
    if (err instanceof SetupError) return createTable(project, { ...options, setup: false });
    throw err;
  }
}

/** The player a move is made by, or undefined for the table itself. */
export function playerOf(move: Move, players: readonly string[] = PLAYERS): string | undefined {
  return players[move.who % (players.length + 1)];
}

/** What a table offers a move to pick from. */
interface Scene {
  state: TableState;
  catalog: Catalog;
  /** Who the move may name: the players at the table. */
  players: readonly string[];
  loose: string[];
  /** Loose pieces that can be turned over, turned round, stacked, rolled or set. */
  flippable: string[];
  turnable: string[];
  stackable: string[];
  rollable: string[];
  valued: string[];
  stacks: string[];
  stacked: string[];
  pieces: string[];
  /** Stacks and bags, by the names `draw` takes. */
  sources: string[];
  spots: string[];
  marks: { at: string; stamp?: string }[];
  /** The surfaces, those besides the Centre first, as most surface commands take only those. */
  surfaces: string[];
}

/** The loose pieces whose component can do something. */
function able(
  state: TableState,
  catalog: Catalog,
  can: (type: ComponentType) => boolean,
): string[] {
  return Object.values(state.objects)
    .filter(
      (o): o is Piece =>
        o.kind === 'piece' && onTable(o) && !!catalog[o.type] && can(catalog[o.type]!),
    )
    .map((o) => o.id)
    .sort();
}

function sceneOf(state: TableState, catalog: Catalog, players: readonly string[]): Scene {
  const objects = Object.values(state.objects).sort((a, b) => (a.id < b.id ? -1 : 1));
  const pieces = objects.filter((o): o is Piece => o.kind === 'piece');
  const stacks = objects.filter((o) => o.kind === 'stack').map((o) => o.id);
  const onTop = objects.filter(onTable);
  return {
    state,
    catalog,
    players,
    loose: onTop.map((o) => o.id),
    flippable: able(state, catalog, (t) => sidesOf(t) === 2),
    turnable: able(state, catalog, (t) => rotationStep(t) !== undefined),
    stackable: able(state, catalog, isStackable),
    rollable: able(state, catalog, (t) => !!valuesOf(t)?.controls.includes('roll')),
    valued: able(state, catalog, (t) => !!valuesOf(t)),
    stacks,
    stacked: pieces.filter((p) => p.parent).map((p) => p.id),
    pieces: pieces.map((p) => p.id),
    sources: [...stacks, ...Object.keys(bagCounts(state)).sort()],
    spots: allSpots(state, catalog)
      .filter((s) => !takesMarks(s.mode))
      .map((s) => s.ref),
    marks: pieces.filter(onTable).flatMap((piece) =>
      markBoxes(piece, catalog).map((box) => ({
        at: `${piece.id}/${box.key}`,
        ...(box.stamps[0] ? { stamp: box.stamps[0].id } : {}),
      })),
    ),
    surfaces: surfacesOf(state)
      .map((s) => s.id)
      .sort((a, b) => Number(a === CENTRE) - Number(b === CENTRE)),
  };
}

/** One of a list by a pick, or a name nothing has, for a move with nothing to pick. */
function one<T>(list: readonly T[], pick: number, none: T): T {
  return list.length === 0 ? none : list[pick % list.length]!;
}

function some(list: readonly string[], move: Move): string[] {
  return [...new Set(move.picks.map((p) => one(list, p, 'nothing')))];
}

/** Pieces that can take the command, or, one move in four, any loose ones. */
function fit(scene: Scene, list: readonly string[], move: Move): string[] {
  return some(move.count % 4 === 0 ? scene.loose : list, move);
}

/** The places a move can send things: a point, a hand, a spot, a surface or a stack. */
const TARGETS: ((scene: Scene, pick: number, move: Move) => Target)[] = [
  (_, __, move) => move.at,
  (scene, pick) => `hand:${one(scene.players, pick, 'nobody')}`,
  (scene, pick) => one(scene.spots, pick, 'nothing/nowhere'),
  (scene, pick) => `surface:${one(scene.surfaces, pick, 'centre')}`,
  (scene, pick) => one(scene.loose, pick, 'nothing'),
];

function target(scene: Scene, move: Move): Target {
  return TARGETS[move.count % TARGETS.length]!(scene, move.picks.at(-1)!, move);
}

const face = (move: Move) => (move.flag ? ('down' as const) : ('up' as const));
const LAYOUTS = ['pile', 'fan', 'spread'] as const;

/** Each kind of command, made from a move and the table it is made on. */
const BUILDERS: ((scene: Scene, move: Move) => Command)[] = [
  (s, m) => ({ type: 'move', ids: some(s.loose, m), to: target(s, m), face: face(m) }),
  (s, m) => ({ type: 'move', ids: some(s.loose, m), by: m.at }),
  (s, m) => {
    const ids = some(s.loose, m);
    return { type: 'arrange', ids, at: ids.map((_, i) => [m.at[0] + 40 * i, m.at[1]]) };
  },
  (s, m) => ({ type: 'flip', ids: fit(s, s.flippable, m) }),
  (s, m) =>
    m.flag
      ? { type: 'rotate', ids: fit(s, s.turnable, m), steps: m.count - 3 }
      : { type: 'rotate', ids: fit(s, s.turnable, m), degrees: m.at[0] },
  (s, m) => {
    const [onto, ...ids] = fit(s, s.stackable, m);
    return {
      type: 'stack',
      ids: ids.length > 0 ? ids : [one(s.stackable, m.count, 'nothing')],
      onto: onto!,
    };
  },
  (s, m) => ({
    type: 'draw',
    from: one(s.sources, m.picks[0]!, 'nothing'),
    count: m.count,
    bottom: m.flag,
    to: target(s, m),
  }),
  (s, m) => ({
    type: 'deal',
    from: one(s.stacks, m.picks[0]!, 'nothing'),
    to: s.players.map((p) => `hand:${p}`),
    count: m.count,
    face: face(m),
  }),
  (s, m) => ({ type: 'take', id: one(s.stacked, m.picks[0]!, 'nothing'), to: target(s, m) }),
  (s, m) => ({
    type: 'layout',
    id: one(s.stacks, m.picks[0]!, 'nothing'),
    layout: LAYOUTS[m.count % 3]!,
  }),
  (s, m) => ({ type: 'shuffle', id: one(s.stacks, m.picks[0]!, 'nothing') }),
  orderOf,
  (s, m) => ({ type: 'roll', id: fit(s, s.rollable, m)[0]! }),
  (s, m) => ({ type: 'setValue', id: fit(s, s.valued, m)[0]!, value: m.count }),
  (s, m) => ({ type: 'lock', ids: some(s.loose, m), locked: m.flag }),
  (s, m) => {
    const spot = one(s.marks, m.picks[0]!, { at: 'nothing/boxes/0' });
    const what = spot.stamp && !m.flag ? { stamp: spot.stamp } : { text: String(m.count) };
    return { type: 'mark', at: spot.at, ...what };
  },
  (s, m) => ({ type: 'erase', at: one(s.marks, m.picks[0]!, { at: 'nothing/boxes/0' }).at }),
  (_, m) => ({ type: 'addSurface', id: `extra-${m.count}`, seat: m.flag }),
  (s, m) => ({
    type: 'editSurface',
    id: one(s.surfaces, m.picks[0]!, 'centre'),
    name: `Surface ${m.count}`,
    seat: m.flag,
  }),
  (s, m) => ({ type: 'removeSurface', id: one(s.surfaces, m.picks[0]!, 'centre') }),
  (s, m) => {
    const player = playerOf(m, s.players);
    return {
      type: 'sit',
      surface: one(s.surfaces, m.picks[0]!, 'centre'),
      ...(player ? { player } : {}),
    };
  },
  () => ({ type: 'endTurn' }),
  (s, m) => {
    const player = playerOf(m, s.players);
    return player
      ? { type: 'setTurn', player, round: m.count + 1 }
      : { type: 'setTurn', everyone: true };
  },
  () => ({ type: 'stopTurns' }),
];

/** Puts a stack's pieces, or a player's hand, in another order: the same pieces, turned round. */
function orderOf(scene: Scene, move: Move): Command {
  const id = one(scene.stacks, move.picks[0]!, 'nothing');
  const stack = scene.state.objects[id];
  const items = stack?.kind === 'stack' ? stack.items : [];
  const by = items.length === 0 ? 0 : move.count % items.length;
  return { type: 'order', id, items: [...items.slice(by), ...items.slice(0, by)] };
}

/** The command a move makes on this table. */
export function commandFor(
  state: TableState,
  catalog: Catalog,
  move: Move,
  players: readonly string[] = PLAYERS,
): Command {
  return BUILDERS[move.kind % BUILDERS.length]!(sceneOf(state, catalog, players), move);
}
