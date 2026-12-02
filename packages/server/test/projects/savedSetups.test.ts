import { existsSync } from 'node:fs';
import { appendFile, cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  applyCommand,
  type Command,
  createTable,
  onTable,
  type TableObject,
  type TableState,
} from '@trayful/core';
import { afterEach, describe, expect, it } from 'vitest';
import { saveSetup, setupText } from '../../src/projects/savedSetups.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function open(): Promise<{ ws: Workspace; dir: string; id: string }> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-setups-')), 'game');
  await cp(examplePath('harvest-moon'), dir, { recursive: true });
  workspace = await Workspace.open(dir, { watch: false });
  return { ws: workspace, dir, id: workspace.active.projectId };
}

/** What a setup can say about each object lying on the table. */
function laidOut(state: TableState) {
  const what = (o: TableObject) => ({
    surface: o.surface ?? 'centre',
    locked: o.locked ?? false,
    ...(o.snap ? { snap: o.snap } : { pos: o.pos.map(Math.round), rot: o.rot }),
    ...(o.kind === 'piece' ? { face: o.face } : { cards: o.items.length }),
  });
  return Object.fromEntries(
    Object.values(state.objects)
      .filter(onTable)
      .map((o) => [o.id, what(o)]),
  );
}

describe('saveSetup', () => {
  it('writes a setup that lays the table out again as it lay', async () => {
    const { ws, id, dir } = await open();
    const project = ws.project(id);
    let table = createTable(project, { name: 't', seed: 7 });
    const commands: Command[] = [
      { type: 'draw', from: 'deck:actions', to: [500, 120], face: 'up' },
      { type: 'draw', from: 'deck:actions', to: 'hand:bo' },
      { type: 'move', ids: ['worker.red.1'], to: 'main-board/fields/2' },
      { type: 'rotate', ids: ['worker.green.1'], steps: 1 },
    ];
    for (const command of commands) table = applyCommand(table, command, project.types);

    const saved = await saveSetup(ws, id, table, { name: 'Mid game' });
    expect(saved).toEqual({ id: 'mid-game', file: 'setups/mid-game.yaml', inHands: 1 });
    const text = await readFile(path.join(dir, saved.file), 'utf8');
    expect(text).toContain('name: Mid game');
    expect(text).toContain('place: { deck: actions }');

    const again = createTable(ws.project(id), { name: 'u', seed: 1, setup: 'mid-game' });
    // The card in the hand goes back into the deck.
    const before = laidOut(table);
    expect(laidOut(again)).toEqual({
      ...before,
      'deck:actions': { ...before['deck:actions'], cards: 4 },
    });
  });

  it('keeps the surfaces and seats, and counts the cards dealt into hands', async () => {
    const { ws, id } = await open();
    const table = createTable(ws.project(id), {
      name: 't',
      seed: 7,
      setup: '2-player-farms',
      players: 2,
    });
    const saved = await saveSetup(ws, id, table, { name: 'Farms again' });
    expect(saved.inHands).toBe(4);
    const again = createTable(ws.project(id), { name: 'u', seed: 1, setup: saved.id });
    expect(again.surfaces).toEqual(table.surfaces);
    const onFarms = (state: TableState) =>
      Object.values(state.objects)
        .filter((o) => o.surface === 'red')
        .map((o) => [o.id, o.pos]);
    expect(onFarms(again)).toEqual(onFarms(table));
  });

  it('asks before replacing a setup, and replaces it when told to', async () => {
    const { ws, id } = await open();
    const table = createTable(ws.project(id), { name: 't', seed: 7 });
    await expect(saveSetup(ws, id, table, { name: '2-player' })).rejects.toThrow(
      'There is already a setup "2-player".',
    );
    await expect(
      saveSetup(ws, id, table, { name: '2 player', replace: true }),
    ).resolves.toMatchObject({
      id: '2-player',
    });
    await expect(saveSetup(ws, id, table, { name: '  !! ' })).rejects.toThrow(
      'Give the setup a name',
    );
  });

  it('takes the file back out when trayful.yaml lists setups without it', async () => {
    const { ws, id, dir } = await open();
    await appendFile(path.join(dir, 'trayful.yaml'), 'setups: [setups/2-player.yaml]\n');
    await ws.reload(id);
    const table = createTable(ws.project(id), { name: 't', seed: 7 });
    await expect(saveSetup(ws, id, table, { name: 'Later' })).rejects.toThrow(
      'trayful.yaml lists its setups',
    );
    expect(existsSync(path.join(dir, 'setups/later.yaml'))).toBe(false);
    await writeFile(path.join(dir, 'setups/later.yaml'), 'kept: as it was\n');
    await expect(saveSetup(ws, id, table, { name: 'Later', replace: true })).rejects.toThrow(
      'trayful.yaml lists its setups',
    );
    expect(await readFile(path.join(dir, 'setups/later.yaml'), 'utf8')).toBe('kept: as it was\n');
  });
});

describe('setupText', () => {
  it('writes positions, decks and surfaces on one line each', () => {
    expect(
      setupText({
        kind: 'setup',
        surfaces: [{ id: 'red', name: 'Red farm', seat: true }],
        steps: [{ place: { deck: 'actions' }, at: [1, 2], face: 'down' }],
      }),
    ).toBe(
      [
        'kind: setup',
        'surfaces:',
        '  - { id: red, name: Red farm, seat: true }',
        'steps:',
        '  - place: { deck: actions }',
        '    at: [1, 2]',
        '    face: down',
        '',
      ].join('\n'),
    );
  });
});
