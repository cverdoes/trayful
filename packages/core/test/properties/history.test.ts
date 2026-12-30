// Properties of undo and redo, checked on random games where two players and the
// table take turns making changes and taking them back, in any order.
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { CommandError } from '../../src/commands/index.js';
import { TableEngine } from '../../src/engine.js';
import { SnapError } from '../../src/placement/snap.js';
import { checkIntegrity } from '../../src/table/state.js';
import { commandFor, gameArb, loadExamples, PLAYERS, playerOf, startOf } from './games.js';

let examples: Awaited<ReturnType<typeof loadExamples>>;
beforeAll(async () => {
  examples = await loadExamples();
});

/** Errors a player is shown when a change is refused; anything else is a bug. */
const refused = (err: unknown) => err instanceof CommandError || err instanceof SnapError;

describe('undo and redo, in any order between players', () => {
  it('leave a consistent table, and redo brings back exactly what undo took away', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        const project = examples[game.example];
        const engine = new TableEngine(startOf(game, project), project.types);
        for (const move of game.moves) {
          const command = commandFor(engine.state, project.types, move);
          try {
            engine.dispatch(command, playerOf(move));
          } catch (err) {
            expect(refused(err), String(err)).toBe(true);
          }
          if (!move.flag) continue;
          // Anyone may take back their own latest change, not only who just moved.
          const undoer = PLAYERS[move.count % (PLAYERS.length + 1)];
          const before = engine.state;
          let undone: boolean;
          try {
            undone = engine.undo(undoer);
          } catch (err) {
            // Someone changed the same pieces since: refused, and nothing changes.
            expect(refused(err), String(err)).toBe(true);
            expect(engine.state).toBe(before);
            continue;
          }
          expect(checkIntegrity(engine.state)).toEqual([]);
          if (!undone) continue;
          expect(engine.redo(undoer)).toBe(true);
          expect(engine.state).toEqual(before);
        }
      }),
    );
  });

  it('take a player back to the table they started from when they undo all their changes', async () => {
    await fc.assert(
      fc.property(gameArb, (game) => {
        const project = examples[game.example];
        const start = startOf(game, project);
        const engine = new TableEngine(start, project.types);
        const player = PLAYERS[0];
        for (const move of game.moves) {
          try {
            engine.dispatch(commandFor(engine.state, project.types, move), player);
          } catch (err) {
            expect(refused(err), String(err)).toBe(true);
          }
        }
        while (engine.undo(player));
        expect(engine.state).toEqual(start);
      }),
    );
  });
});
