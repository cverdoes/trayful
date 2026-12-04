import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { handOf, type Command, type ServerMessage } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TableSession } from '../../src/play/session.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace;
let table: TableSession;
let anna: string;
let bo: string;
/** What each player heard, by player id. */
let heard: Record<string, ServerMessage[]>;

beforeEach(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-session-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  table = workspace.active;
  anna = (await workspace.players.join('Anna', 'guest')).player.id;
  bo = (await workspace.players.join('Bo', 'guest')).player.id;
  heard = { [anna]: [], [bo]: [] };
  for (const id of [anna, bo]) table.subscribe((m) => heard[id]!.push(m), id);
});
afterEach(() => workspace.close());

const act = (player: string, command: Command) =>
  expect(table.handle({ type: 'command', command }, player)).toBeUndefined();

/** What the last table a player was sent says was renamed for them. */
function lastRenamed(player: string) {
  const states = heard[player]!.filter((m) => m.type === 'state');
  return states.at(-1)?.renamed;
}

describe('a card a player turns over', () => {
  it('is renamed for that player only, so it stays selected and nobody else learns more', () => {
    act(anna, { type: 'draw', from: 'deck:actions', count: 1, to: `hand:${anna}` });
    const card = handOf(table.engine.state, anna)[0]!.id;
    act(anna, { type: 'move', ids: [card], to: [100, 100] });
    expect(lastRenamed(anna)).toBeUndefined();

    act(anna, { type: 'flip', ids: [card] });
    const alias = lastRenamed(anna)?.[card];
    expect(alias).toMatch(/^hidden-/);
    expect(lastRenamed(bo)).toBeUndefined();

    act(anna, { type: 'flip', ids: [alias!] });
    expect(lastRenamed(anna)).toEqual({ [alias!]: card });
    expect(lastRenamed(bo)).toBeUndefined();
  });
});
