// The privacy property, checked on random games: two tables that differ only in what
// a player may not see look the same to that player. So no view can give away another
// hand, a bag's contents, the face of a face-down piece, or the next shuffle.
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand } from '../../src/commands/index.js';
import {
  AliasBook,
  backData,
  fullView,
  isHidden,
  viewFor,
  withoutOtherHands,
} from '../../src/views/privacy.js';
import type { Catalog, Piece, TableObject, TableState } from '../../src/table/state.js';
import { commandFor, gameArb, loadExamples, PLAYERS, startOf, type Game } from './games.js';

let examples: Awaited<ReturnType<typeof loadExamples>>;
beforeAll(async () => {
  examples = await loadExamples();
});

/** Plays a game's moves, skipping the refused ones. */
function play(game: Game): TableState {
  const { types } = examples[game.example];
  let state = startOf(game, examples[game.example]);
  for (const move of game.moves) {
    try {
      state = applyCommand(state, commandFor(state, types, move), types);
    } catch {
      // Refused: the table stays as it was.
    }
  }
  return state;
}

/** What a viewer sees, with stand-in ids handed out from the start, as on a fresh connection. */
function seenBy(state: TableState, viewer: string | undefined, catalog: Catalog) {
  let next = 0;
  return viewFor(state, viewer, new AliasBook(() => String(++next)), catalog);
}

/** Whether a piece is gone from the viewer's view altogether: in another hand, or in a bag. */
const outOfSight = (piece: Piece, viewer: string | undefined) =>
  !!piece.bag || (!!piece.hand && piece.hand !== viewer);

/**
 * Whether two pieces hidden from the viewer could be told apart without peeking: both
 * out of sight, or both face down on the table with the same back.
 */
function lookAlike(a: Piece, b: Piece, viewer: string | undefined, catalog: Catalog): boolean {
  if (!isHidden(a, viewer) || !isHidden(b, viewer)) return false;
  if (outOfSight(a, viewer) && outOfSight(b, viewer)) return true;
  if (outOfSight(a, viewer) || outOfSight(b, viewer) || a.type !== b.type) return false;
  return JSON.stringify(backData(a, catalog)) === JSON.stringify(backData(b, catalog));
}

/** What may differ between look-alike pieces: anything out of sight, only the face when face down. */
const OUT_OF_SIGHT = ['type', 'data', 'marks', 'value'] as const;
const FACE = ['data', 'marks'] as const;

/** A piece with some of its fields taken from another. */
function withFields(piece: Piece, from: Piece, keys: readonly (keyof Piece)[]): Piece {
  const own = Object.entries(piece).filter(([key]) => !(keys as readonly string[]).includes(key));
  const taken = keys.flatMap((key) => (from[key] === undefined ? [] : [[key, from[key]]]));
  return Object.fromEntries([...own, ...taken]) as Piece;
}

/** The table with the secrets of pairs of look-alike pieces swapped, and another random state. */
function swapSecrets(
  state: TableState,
  viewer: string | undefined,
  catalog: Catalog,
  picks: number[],
): TableState {
  const hidden = Object.values(state.objects).filter(
    (o): o is Piece => o.kind === 'piece' && isHidden(o, viewer),
  );
  const objects: Record<string, TableObject> = { ...state.objects };
  for (const pick of picks) {
    const a = hidden[pick % Math.max(hidden.length, 1)];
    const b = a && hidden.find((p) => p !== a && lookAlike(a, p, viewer, catalog));
    if (!a || !b) continue;
    const keys = outOfSight(a, viewer) ? OUT_OF_SIGHT : FACE;
    const [nowA, nowB] = [objects[a.id] as Piece, objects[b.id] as Piece];
    objects[a.id] = withFields(nowA, nowB, keys);
    objects[b.id] = withFields(nowB, nowA, keys);
  }
  return { ...state, rng: (state.rng + 1) % 2 ** 31, seed: state.seed + 1, objects };
}

/** The table with a hidden piece known by another id everywhere it is named. */
function renamed(state: TableState, id: string, to: string): TableState {
  const name = (ref: string | undefined) => {
    if (ref === undefined) return undefined;
    const [owner, ...rest] = ref.split('/');
    return [owner === id ? to : owner, ...rest].join('/');
  };
  const objects: Record<string, TableObject> = {};
  for (const object of Object.values(state.objects)) {
    const snap = object.snap && { snap: name(object.snap)! };
    const next: TableObject =
      object.kind === 'stack'
        ? { ...object, items: object.items.map((i) => (i === id ? to : i)), ...snap }
        : {
            ...object,
            id: object.id === id ? to : object.id,
            ...(object.parent === id ? { parent: to } : {}),
            ...snap,
            ...(object.bag ? { bag: name(object.bag)! } : {}),
          };
    objects[next.id] = next;
  }
  return { ...state, objects };
}

const viewerArb = fc.constantFrom(undefined, ...PLAYERS);

describe('what a player sees', () => {
  it('is the same for tables that differ only in what is hidden from them', async () => {
    await fc.assert(
      fc.property(
        gameArb,
        viewerArb,
        fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
        (game, viewer, picks) => {
          const { types } = examples[game.example];
          const state = play(game);
          const twin = swapSecrets(state, viewer, types, picks);
          expect(seenBy(twin, viewer, types)).toEqual(seenBy(state, viewer, types));
        },
      ),
    );
  });

  it('never gives away the id of a piece hidden from them', async () => {
    await fc.assert(
      fc.property(gameArb, viewerArb, fc.nat(), (game, viewer, pick) => {
        const { types } = examples[game.example];
        const state = play(game);
        const hidden = Object.values(state.objects).filter(
          (o) => o.kind === 'piece' && isHidden(o, viewer),
        );
        fc.pre(hidden.length > 0);
        const secret = hidden[pick % hidden.length]!.id;
        const twin = renamed(state, secret, 'a-different-id');
        expect(seenBy(twin, viewer, types)).toEqual(seenBy(state, viewer, types));
      }),
    );
  });

  it('never includes the random generator, which predicts the next shuffle', async () => {
    await fc.assert(
      fc.property(gameArb, viewerArb, (game, viewer) => {
        const { types } = examples[game.example];
        const state = play(game);
        let next = 0;
        const views = [
          viewFor(state, viewer, new AliasBook(() => String(++next)), types),
          fullView(state),
          withoutOtherHands(state, viewer),
        ];
        for (const view of views) {
          expect(view).not.toHaveProperty('seed');
          expect(view).not.toHaveProperty('rng');
        }
      }),
    );
  });
});
