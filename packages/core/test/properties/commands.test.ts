// Properties every command keeps, checked on random games: a refused command changes
// nothing, an accepted one leaves a consistent table that loses or gains no piece,
// the same moves give the same table, and every table saves and loads unchanged.
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, CommandError } from '../../src/commands/index.js';
import { SnapError } from '../../src/placement/snap.js';
import {
  checkIntegrity,
  fromTableFile,
  toTableFile,
  type TableState,
} from '../../src/table/state.js';
import { commandFor, gameArb, loadExamples, startOf, type Game } from './games.js';

let examples: Awaited<ReturnType<typeof loadExamples>>;
beforeAll(async () => {
  examples = await loadExamples();
});

/** The ids of the pieces on a table: what is in the box, wherever it lies. */
function pieceIds(state: TableState): string[] {
  return Object.values(state.objects)
    .filter((o) => o.kind === 'piece')
    .map((o) => o.id)
    .sort();
}

/** Plays a game's moves, calling `step` with each table, command and outcome. */
function play(
  game: Game,
  step?: (before: TableState, after: TableState | Error) => void,
): TableState {
  const project = examples[game.example];
  let state = startOf(game, project);
  for (const move of game.moves) {
    const command = commandFor(state, project.types, move);
    let after: TableState | Error;
    try {
      after = applyCommand(state, command, project.types);
    } catch (err) {
      after = err as Error;
    }
    step?.(state, after);
    if (!(after instanceof Error)) state = after;
  }
  return state;
}

describe('every command, on any table', () => {
  it('is either refused with a reason for the player, changing nothing, or leaves a consistent table', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        play(game, (before, after) => {
          const copy = structuredClone(before);
          if (after instanceof Error) {
            // A refusal is one the player can read, never a crash in the engine.
            expect(
              [CommandError, SnapError].some((kind) => after instanceof kind),
              after.stack,
            ).toBe(true);
          } else {
            expect(checkIntegrity(after)).toEqual([]);
          }
          // Commands never change the table they are given.
          expect(before).toEqual(copy);
        });
      }),
    );
  });

  it('never makes or loses a piece', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        const project = examples[game.example];
        const pieces = pieceIds(startOf(game, project));
        expect(pieceIds(play(game))).toEqual(pieces);
      }),
    );
  });

  it('gives the same table for the same seed and the same moves', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        expect(play(game)).toEqual(play(game));
      }),
    );
  });

  it('leaves a table that saves to its file and loads back the same', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        const state = play(game);
        expect(fromTableFile(JSON.parse(JSON.stringify(toTableFile(state))))).toEqual(state);
      }),
    );
  });
});
