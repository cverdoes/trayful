// The playtest property, checked on random games: replaying a playtest's log gives
// the table exactly as it was after every change while it was played, undo and redo
// and starting over included.
import { toTableFile, type TableState } from '@trayful/core';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaytestReplays } from '../../src/play/playtestReplay.js';
import { gameArb, HIDING_EXAMPLES, messageFor, moverOf, scratch, type Scratch } from './tables.js';

const scratches = new Map<string, Scratch>();
beforeAll(async () => {
  for (const example of HIDING_EXAMPLES) scratches.set(example, await scratch(example));
});
afterAll(async () => {
  for (const { workspace } of scratches.values()) await workspace.close();
});

let tables = 0;
const replays = new PlaytestReplays();

describe('replaying a playtest', () => {
  it('shows the table as it was after each change, at every step', async () => {
    await fc.assert(
      fc.asyncProperty(gameArb, fc.constantFrom(...HIDING_EXAMPLES), async (game, example) => {
        const { workspace, dir, anna, bo } = scratches.get(example)!;
        const players = [anna, bo];
        const table = await workspace.table(workspace.active.projectId, `replay-${++tables}`, {
          seed: game.seed,
          setup: game.setup ? undefined : false,
        });
        await workspace.startPlaytest(table, anna);
        const live: TableState[] = [table.engine.state];
        table.engine.subscribe((state) => live.push(state));
        for (const move of game.moves) {
          const player = moverOf(move, players);
          // Starting over now and then, as a reset is a step of its own in the log.
          const message =
            move.count === 6 && move.flag
              ? { type: 'reset' as const }
              : messageFor(move, table.viewFor(player), table.project.types, players);
          table.handle(message, player);
        }
        const { id } = await table.playtests.end(anna);
        for (const [step, state] of live.entries()) {
          const frame = await replays.frame(dir, id, step);
          expect(frame.state, `step ${step} of ${live.length - 1}`).toEqual(toTableFile(state));
        }
        expect((await replays.frame(dir, id, live.length)).step).toBe(live.length - 1);
        await table.close();
      }),
      { numRuns: 40 },
    );
  });
});
