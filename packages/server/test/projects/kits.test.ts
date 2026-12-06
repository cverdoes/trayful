import { cp, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { setInventory, upsertType } from '../../src/projects/authoring.js';
import { setPlayerColors } from '../../src/projects/kits.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function open(): Promise<{ ws: Workspace; dir: string }> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-kits-')), 'game');
  await cp(examplePath('starter'), dir, { recursive: true });
  workspace = await Workspace.open(dir, { watch: false });
  return { ws: workspace, dir };
}

const manifestText = (dir: string) => readFile(path.join(dir, 'trayful.yaml'), 'utf8');
const pawns = (ws: Workspace, id: string) =>
  ws
    .project(id)
    .components.filter((c) => c.type === 'pawn')
    .map((c) => c.id);

describe('player colours', () => {
  it('make a kit for each colour, and take a colour that is gone out of the box', async () => {
    const { ws, dir } = await open();
    const id = ws.active.projectId;
    await setPlayerColors(ws, id, ['blue', { color: 'orange', name: 'Orange' }]);
    expect(await manifestText(dir)).toContain(
      'playerColors: [blue, {color: orange, name: Orange}]',
    );
    await upsertType(ws, id, { id: 'pawn', size: 16, is: 'piece', face: { fill: '{{player}}' } });
    await setInventory(ws, id, 'pawn', { entries: [{ kit: true, count: 2 }] });
    expect(pawns(ws, id)).toEqual(['pawn.blue.1', 'pawn.blue.2', 'pawn.orange.1', 'pawn.orange.2']);

    await setPlayerColors(ws, id, ['orange']);
    expect(pawns(ws, id)).toEqual(['pawn.orange.1', 'pawn.orange.2']);
  });

  it('cannot be removed while a kit needs them, and are removed once none does', async () => {
    const { ws, dir } = await open();
    const id = ws.active.projectId;
    await setPlayerColors(ws, id, ['blue']);
    await upsertType(ws, id, { id: 'pawn', size: 16, is: 'piece' });
    await setInventory(ws, id, 'pawn', { entries: [{ kit: true }] });
    await expect(setPlayerColors(ws, id, [])).rejects.toThrow(/no player colours/);
    expect(await manifestText(dir)).toContain('playerColors');

    await setInventory(ws, id, 'pawn', { entries: [{}] });
    await setPlayerColors(ws, id, []);
    expect(await manifestText(dir)).not.toContain('playerColors');
    await expect(setPlayerColors(ws, id, ['Not A Slug'])).rejects.toThrow(/player colours/);
  });
});
