import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthoringError, ConflictError } from '../../src/projects/authoring.js';
import { fileText, projectFiles, saveFileText } from '../../src/projects/projectFiles.js';
import { deleteSetup, renameSetup, setDefaultSetup } from '../../src/projects/setupFiles.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function open(): Promise<{ ws: Workspace; dir: string; id: string }> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-files-')), 'game');
  await cp(examplePath('harvest-moon'), dir, { recursive: true });
  workspace = await Workspace.open(dir, { watch: false });
  return { ws: workspace, dir, id: workspace.active.projectId };
}

describe('projectFiles', () => {
  it('lists the YAML files the project loads, the manifest first', async () => {
    const { ws, id } = await open();
    const files = projectFiles(ws.project(id));
    expect(files.slice(0, 3)).toEqual([
      { file: 'trayful.yaml', kind: 'manifest' },
      { file: 'inventory.yaml', kind: 'inventory' },
      { file: 'assets.yaml', kind: 'assets' },
    ]);
    expect(files.filter((f) => f.kind === 'setup')).toEqual([
      { file: 'setups/2-player-farms.yaml', kind: 'setup', setup: '2-player-farms' },
      { file: 'setups/2-player.yaml', kind: 'setup', setup: '2-player' },
    ]);
    expect(files.some((f) => f.kind === 'library')).toBe(true);
  });
});

describe('fileText and saveFileText', () => {
  it('reads a file and saves it back exactly as typed, comments and all', async () => {
    const { ws, id, dir } = await open();
    const { text, baseHash } = await fileText(ws, id, 'trayful.yaml');
    const edited = text.replace('version: ', '# Bumped by hand\nversion: ');
    const saved = await saveFileText(ws, id, 'trayful.yaml', { text: edited, baseHash });
    expect(await readFile(path.join(dir, 'trayful.yaml'), 'utf8')).toBe(edited);
    expect(saved.baseHash).not.toBe(baseHash);
  });

  it('refuses paths that are not project YAML files', async () => {
    const { ws, id } = await open();
    await expect(fileText(ws, id, '../secret.yaml')).rejects.toThrow(AuthoringError);
    await expect(fileText(ws, id, 'data/crops.csv')).rejects.toThrow(/not one of the project/);
    await expect(fileText(ws, id, 'tables/table-1.json')).rejects.toThrow(/not one of/);
  });

  it('refuses text that is not YAML, or that breaks the project, and keeps the file', async () => {
    const { ws, id, dir } = await open();
    const before = await readFile(path.join(dir, 'trayful.yaml'), 'utf8');
    await expect(saveFileText(ws, id, 'trayful.yaml', { text: 'name: [unclosed' })).rejects.toThrow(
      AuthoringError,
    );
    await expect(
      saveFileText(ws, id, 'trayful.yaml', { text: before.replace('setup: 2-player', 'setup: x') }),
    ).rejects.toThrow(/would break the project/);
    expect(await readFile(path.join(dir, 'trayful.yaml'), 'utf8')).toBe(before);
  });

  it('refuses to overwrite a file changed since it was read', async () => {
    const { ws, id, dir } = await open();
    const { text, baseHash } = await fileText(ws, id, 'inventory.yaml');
    await writeFile(path.join(dir, 'inventory.yaml'), `${text}\n# changed elsewhere\n`);
    await expect(saveFileText(ws, id, 'inventory.yaml', { text, baseHash })).rejects.toThrow(
      ConflictError,
    );
  });
});

describe('setups', () => {
  it('renames a setup, keeping its id and file', async () => {
    const { ws, id, dir } = await open();
    expect(await renameSetup(ws, id, '2-player', '  Head to head ')).toEqual({
      id: '2-player',
      name: 'Head to head',
    });
    expect(ws.project(id).setups['2-player']?.name).toBe('Head to head');
    const text = await readFile(path.join(dir, 'setups/2-player.yaml'), 'utf8');
    expect(text).toMatch(/^# yaml-language-server/);
    await expect(renameSetup(ws, id, 'nope', 'X')).rejects.toThrow(/no setup "nope"/);
    await expect(renameSetup(ws, id, '2-player', ' ')).rejects.toThrow(/Give the setup a name/);
  });

  it('sets the default setup, or takes it out', async () => {
    const { ws, id } = await open();
    await setDefaultSetup(ws, id, '2-player-farms');
    expect(ws.project(id).manifest.setup).toBe('2-player-farms');
    await setDefaultSetup(ws, id, null);
    expect(ws.project(id).manifest.setup).toBeUndefined();
    await expect(setDefaultSetup(ws, id, 'nope')).rejects.toThrow(/no setup/);
  });

  it('deletes a setup, and the manifest stops naming it', async () => {
    const { ws, id, dir } = await open();
    expect(await deleteSetup(ws, id, '2-player')).toEqual({
      id: '2-player',
      files: ['setups/2-player.yaml', 'trayful.yaml'],
    });
    expect(existsSync(path.join(dir, 'setups/2-player.yaml'))).toBe(false);
    expect(ws.project(id).manifest.setup).toBeUndefined();
    expect(Object.keys(ws.project(id).setups)).toEqual(['2-player-farms']);
  });

  it('takes a deleted setup out of a manifest that lists it by path', async () => {
    const { ws, id, dir } = await open();
    const manifest = path.join(dir, 'trayful.yaml');
    const text = await readFile(manifest, 'utf8');
    await writeFile(
      manifest,
      text.replace('setup: 2-player', 'setups: [setups/2-player.yaml, setups/2-player-farms.yaml]'),
    );
    await ws.reload(id);
    await deleteSetup(ws, id, '2-player-farms');
    expect(ws.project(id).manifest.setups).toEqual(['setups/2-player.yaml']);
  });
});
