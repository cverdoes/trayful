// Tables for the server's property tests: an example project copied to a scratch
// folder, two players at it, and their random moves sent the way a browser sends them,
// built from the table as that player was last shown it.
import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Catalog, ClientMessage, TableView } from '@trayful/core';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';
// The random moves of the core's property tests, so both play the same games.
import { commandFor, type Move } from '../../../core/test/properties/games.js';

export { gameArb, type Move } from '../../../core/test/properties/games.js';

/** The examples with hidden pieces to keep: cards in hands and decks, and pieces in bags. */
export const HIDING_EXAMPLES = ['harvest-moon', 'piecepack'] as const;

/** A workspace on a copy of an example, with two players, Anna and Bo, who have joined. */
export interface Scratch {
  workspace: Workspace;
  dir: string;
  anna: string;
  bo: string;
}

export async function scratch(example: string): Promise<Scratch> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-property-')), 'game');
  await cp(examplePath(example), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  const workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  const anna = (await workspace.players.join('Anna', 'guest')).player.id;
  const bo = (await workspace.players.join('Bo', 'guest')).player.id;
  return { workspace, dir, anna, bo };
}

/** Who makes a move: one of the two players, never the table itself. */
export function moverOf(move: Move, players: readonly string[]): string {
  return players[move.who % players.length]!;
}

/**
 * What a player sends for a move, made from the table as they see it: mostly a
 * command, sometimes an undo or redo, or looking through a pile and stopping.
 */
export function messageFor(
  move: Move,
  view: TableView,
  catalog: Catalog,
  players: readonly string[],
): ClientMessage {
  switch (Math.floor(move.kind / 24) % 8) {
    case 0:
      return { type: 'undo' };
    case 1:
      return { type: 'redo' };
    case 2: {
      const piles = Object.values(view.objects).filter((o) => o.kind === 'stack');
      const pile = piles[move.picks[0]! % Math.max(piles.length, 1)];
      return {
        type: 'look',
        id: pile?.id ?? 'nothing',
        ...(move.flag ? { top: move.count + 1 } : {}),
      };
    }
    case 3:
      return { type: 'stop-looking' };
    default:
      // A view is a table without its random generator, which picking a move never reads.
      return {
        type: 'command',
        command: commandFor({ ...view, seed: 0, rng: 0 }, catalog, move, players),
      };
  }
}
