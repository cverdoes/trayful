import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServerMessage, Stack } from '@trayful/core';
import type { ResolvedType } from '@trayful/formats';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addAsset,
  AuthoringError,
  ConflictError,
  libraryFiles,
  removeType,
  setInventory,
  upsertType,
} from '../../src/projects/authoring.js';
import { createProjectFolder } from '../../src/projects/starter.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const example = examplePath('harvest-moon');

/** A folder holding a copy of the example and a project made from the starter. */
async function scratchWorkspace(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'trayful-ws-'));
  await cp(example, path.join(root, 'harvest-moon'), {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  await createProjectFolder(path.join(root, 'starter-game'), 'Starter Game');
  return root;
}

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function open(options: Parameters<typeof Workspace.open>[1] = {}) {
  const root = await scratchWorkspace();
  workspace = await Workspace.open(root, { seed: 1, watch: false, ...options });
  return workspace;
}

/** A loaded type as its library file writes it, without what the loader adds. */
function asWritten(type: ResolvedType) {
  return Object.fromEntries(
    Object.entries(type).filter(([key]) => key !== 'source' && key !== 'normalizedFields'),
  );
}

/** A written type with another corner radius on its face. */
function withCorner(type: ReturnType<typeof asWritten>, corner: number) {
  return { ...type, face: { ...(type.face as object), corner } };
}

describe('Workspace', () => {
  it('serves a folder of projects and opens the first one', async () => {
    const ws = await open();
    expect(ws.projects().map((p) => p.id)).toEqual(['harvest-moon', 'starter-game']);
    expect(ws.active.projectId).toBe('harvest-moon');
    expect(ws.project('starter-game').manifest.name).toBe('Starter Game');
  });

  it('opens one project folder with the projects beside it, and makes new ones there', async () => {
    const root = await scratchWorkspace();
    workspace = await Workspace.open(path.join(root, 'starter-game'), { watch: false });
    expect(workspace.root).toBe(root);
    expect(workspace.active.projectId).toBe('starter-game');
    expect(workspace.projects().map((p) => p.id)).toEqual(['harvest-moon', 'starter-game']);
    const entry = await workspace.createProject('More');
    expect(entry.dir).toBe(path.join(root, 'more'));
  });

  it('takes in project folders added to the base after it opened', async () => {
    const ws = await open();
    expect(await ws.rescan()).toEqual([]);
    await createProjectFolder(path.join(ws.root, 'later'), 'Later');
    expect((await ws.rescan()).map((e) => e.id)).toEqual(['later']);
    expect(ws.project('later').manifest.name).toBe('Later');
  });

  it('moves the players of a project served on its own to the base', async () => {
    const root = await scratchWorkspace();
    const old = path.join(root, 'starter-game', '.trayful', 'players.json');
    await mkdir(path.dirname(old), { recursive: true });
    await writeFile(old, JSON.stringify({ players: [] }));
    workspace = await Workspace.open(path.join(root, 'starter-game'), { watch: false });
    expect(existsSync(old)).toBe(false);
    expect(existsSync(path.join(root, '.trayful', 'players.json'))).toBe(true);
    expect(workspace.notes).toEqual([expect.stringContaining('Moved the players')]);
  });

  it('refuses an empty folder and unknown projects', async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), 'trayful-empty-'));
    await expect(Workspace.open(empty, { watch: false })).rejects.toThrow(/trayful new/);
    const ws = await open();
    expect(() => ws.entry('nope')).toThrow(/No project "nope"/);
  });

  it('creates, duplicates and deletes tables', async () => {
    const ws = await open({ project: 'starter-game' });
    const first = ws.active;
    first.engine.dispatch({ type: 'shuffle', id: 'deck:cards' });
    const copy = await ws.duplicateTable('starter-game', 'table-1', 'branch');
    expect(copy.engine.state.objects).toEqual(first.engine.state.objects);
    expect(copy.engine.state.table).toBe('branch');
    expect(await ws.tables('starter-game')).toEqual(['branch', 'table-1']);

    await expect(ws.duplicateTable('starter-game', 'table-1', 'branch')).rejects.toThrow(
      /already has/,
    );
    await expect(ws.deleteTable('starter-game', 'table-1')).rejects.toThrow(/open another/);
    await ws.deleteTable('starter-game', 'branch');
    expect(await ws.tables('starter-game')).toEqual(['table-1']);
    await expect(ws.table('starter-game', 'missing', { create: false })).rejects.toThrow(
      /no table/,
    );
    await expect(ws.table('starter-game', 'Bad Name')).rejects.toThrow();
  });

  it('renames a table, and tells everyone at it where it went', async () => {
    const ws = await open({ project: 'starter-game' });
    const first = ws.active;
    first.engine.dispatch({ type: 'shuffle', id: 'deck:cards' });
    const told: ServerMessage[] = [];
    first.subscribe((message) => told.push(message));
    const invite = await ws.players.invite('starter-game', 'table-1');
    await ws.duplicateTable('starter-game', 'table-1', 'branch');

    await expect(ws.renameTable('starter-game', 'table-1', 'branch')).rejects.toThrow(
      /already has/,
    );
    await expect(ws.renameTable('starter-game', 'missing', 'other')).rejects.toThrow(/no table/);
    const renamed = await ws.renameTable('starter-game', 'table-1', 'final');
    expect(told.at(-1)).toEqual({ type: 'moved', table: 'final' });
    expect(renamed.engine.state.objects).toEqual(first.engine.state.objects);
    expect(renamed.engine.state.table).toBe('final');
    // Agents were playing on it, and go on playing on it under its new name.
    expect(ws.active).toBe(renamed);
    expect(await ws.tables('starter-game')).toEqual(['branch', 'final']);
    expect(ws.players.byToken(invite.token)?.table).toBe('final');

    // A table nobody has open moves too.
    await ws.renameTable('starter-game', 'branch', 'trunk');
    expect(await ws.tables('starter-game')).toEqual(['final', 'trunk']);
  });

  it('keeps a playtest from losing its table to a rename', async () => {
    const ws = await open({ project: 'starter-game' });
    await ws.startPlaytest(ws.active);
    await expect(ws.renameTable('starter-game', 'table-1', 'final')).rejects.toThrow(
      /End the playtest/,
    );
  });

  it('creates projects from the starter', async () => {
    const ws = await open();
    const entry = await ws.createProject('Moon Market');
    expect(entry.id).toBe('moon-market');
    expect(entry.problems).toEqual([]);
    expect(entry.project?.manifest.name).toBe('Moon Market');
    expect(existsSync(path.join(entry.dir, 'README.md'))).toBe(false);
    const library = await readFile(path.join(entry.dir, 'library', 'cards.yaml'), 'utf8');
    expect(library).toMatch(/\$schema=\.\.\/.*packages\/formats\/schema\/library\.schema\.json/);
    await expect(ws.createProject('Moon Market')).rejects.toThrow(/already/);
  });

  it('creates empty projects, whose first component goes into the empty library file', async () => {
    const ws = await open();
    const entry = await ws.createProject('Blank Slate', { empty: true });
    expect(entry.problems).toEqual([]);
    expect(entry.project?.manifest.name).toBe('Blank Slate');
    expect(entry.project?.components).toEqual([]);
    expect(existsSync(path.join(entry.dir, 'setups'))).toBe(false);
    const manifest = await readFile(path.join(entry.dir, 'trayful.yaml'), 'utf8');
    expect(manifest).toMatch(/\$schema=\.\.\/.*packages\/formats\/schema\/manifest\.schema\.json/);
    const { file } = await upsertType(ws, entry.id, { id: 'meeple', size: 16, is: 'piece' });
    expect(file).toBe('library/components.yaml');
  });

  it('reloads changed files into open tables as one undoable step', async () => {
    const ws = await open({ project: 'starter-game' });
    const session = ws.active;
    const messages: ServerMessage[] = [];
    session.subscribe((m) => messages.push(m));
    const csv = path.join(ws.entry().dir, 'data', 'cards.csv');
    const before = (session.engine.state.objects['deck:cards'] as Stack).items.length;
    await writeFile(csv, (await readFile(csv, 'utf8')) + 'Extra,One more card,4,1\n');

    expect(await ws.reload('starter-game')).toEqual([]);
    expect(ws.entry().version).toBe(2);
    expect((session.engine.state.objects['deck:cards'] as Stack).items).toHaveLength(before + 1);
    expect(messages.map((m) => m.type)).toContain('project');
    session.engine.undo();
    expect((session.engine.state.objects['deck:cards'] as Stack).items).toHaveLength(before);
  });

  it('brings a saved table in line with files changed while it was closed', async () => {
    const ws = await open({ project: 'starter-game' });
    const before = (ws.active.engine.state.objects['deck:cards'] as Stack).items.length;
    const root = path.dirname(ws.entry().dir);
    await ws.close();
    const csv = path.join(root, 'starter-game', 'data', 'cards.csv');
    await writeFile(csv, (await readFile(csv, 'utf8')) + 'Extra,One more card,4,1\n');

    workspace = await Workspace.open(root, { project: 'starter-game', watch: false });
    const deck = workspace.active.engine.state.objects['deck:cards'] as Stack;
    expect(deck.items).toHaveLength(before + 1);
  });

  it('keeps the last good project when files break, and reports the problems', async () => {
    const ws = await open({ project: 'starter-game' });
    const messages: ServerMessage[] = [];
    ws.active.subscribe((m) => messages.push(m));
    await writeFile(
      path.join(ws.entry().dir, 'inventory.yaml'),
      'kind: inventory\ncomponents: 3\n',
    );
    const problems = await ws.reload('starter-game');
    expect(problems[0]).toMatch(/inventory\.yaml/);
    expect(ws.project('starter-game').components.length).toBeGreaterThan(0);
    expect(messages.at(-1)).toMatchObject({ type: 'problems' });
  });
});

describe('watching', () => {
  it('reloads a project when its files are saved', async () => {
    const ws = await open({ project: 'starter-game', watch: true });
    const reloaded = new Promise((resolve) => ws.onReload(resolve));
    const manifest = path.join(ws.entry().dir, 'trayful.yaml');
    const text = await readFile(manifest, 'utf8');
    await writeFile(manifest, text.replace(/^name: .*$/m, 'name: Renamed'));
    await reloaded;
    expect(ws.active.project.manifest.name).toBe('Renamed');
  });
});

describe('authoring', () => {
  it('adds a type next to its kind, keeping comments', async () => {
    const ws = await open({ project: 'starter-game' });
    const result = await upsertType(ws, 'starter-game', {
      id: 'event-card',
      is: 'piece',
      size: [63, 88],
      flippable: true,
      fields: { title: 'string' },
      face: { fill: '#ffffff', labels: [{ field: 'title', at: [5, 5] }] },
    });
    expect(result).toMatchObject({ file: 'library/cards.yaml', created: true });
    const text = await readFile(path.join(ws.entry().dir, 'library', 'cards.yaml'), 'utf8');
    expect(text).toMatch(/^# yaml-language-server/);
    expect(text).toContain('id: event-card');
    expect(ws.active.project.types['event-card']).toBeDefined();

    const updated = await upsertType(ws, 'starter-game', {
      id: 'event-card',
      is: 'piece',
      size: [70, 120],
      fields: { title: 'string' },
    });
    expect(updated.created).toBe(false);
    expect(ws.project('starter-game').types['event-card']!.size).toEqual([70, 120]);
  });

  it('changes a type in place, so the rest of its file stays as written', async () => {
    const ws = await open({ project: 'harvest-moon' });
    const file = path.join(ws.entry().dir, 'library', 'cards.yaml');
    const before = await readFile(file, 'utf8');
    const card = ws.project('harvest-moon').types['action-card']!;
    await upsertType(ws, 'harvest-moon', { ...asWritten(card), face: { ...card.face, corner: 4 } });
    expect(await readFile(file, 'utf8')).toBe(before.replace('corner: 3', 'corner: 4'));
  });

  it('refuses a change made against an older version of the file', async () => {
    const ws = await open({ project: 'starter-game' });
    const { files, types } = await libraryFiles(ws, 'starter-game');
    expect(types.card).toBe('library/cards.yaml');
    const baseHash = files['library/cards.yaml'];
    const card = asWritten(ws.project('starter-game').types.card!);
    await upsertType(ws, 'starter-game', withCorner(card, 1), { baseHash });
    await expect(upsertType(ws, 'starter-game', withCorner(card, 2), { baseHash })).rejects.toThrow(
      ConflictError,
    );
    const { files: now } = await libraryFiles(ws, 'starter-game');
    await upsertType(ws, 'starter-game', withCorner(card, 2), {
      baseHash: now['library/cards.yaml'],
    });
    expect(ws.project('starter-game').types.card!.face?.corner).toBe(2);
  });

  it('lets only one of two changes made at once against the same version through', async () => {
    const ws = await open({ project: 'starter-game' });
    const baseHash = (await libraryFiles(ws, 'starter-game')).files['library/cards.yaml'];
    const card = asWritten(ws.project('starter-game').types.card!);
    const results = await Promise.allSettled([
      upsertType(ws, 'starter-game', withCorner(card, 1), { baseHash }),
      upsertType(ws, 'starter-game', withCorner(card, 2), { baseHash }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    const first = results[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof upsertType>>>;
    // The version handed back is the one written, ready for the next change.
    expect(first.value.library).toEqual(await libraryFiles(ws, 'starter-game'));
    expect(ws.project('starter-game').types.card!.face?.corner).toBe(1);
  });

  it('refuses invalid types and changes that break the project', async () => {
    const ws = await open({ project: 'starter-game' });
    await expect(upsertType(ws, 'starter-game', { id: 'x', is: 'spaceship' })).rejects.toThrow(
      AuthoringError,
    );
    const file = path.join(ws.entry().dir, 'library', 'cards.yaml');
    const before = await readFile(file, 'utf8');
    // The inventory gives cards a title; a card type without that field breaks it.
    await expect(
      upsertType(ws, 'starter-game', { id: 'card', is: 'piece', size: [63, 88], fields: {} }),
    ).rejects.toThrow(/would break the project/);
    expect(await readFile(file, 'utf8')).toBe(before);
    expect(ws.entry().problems).toEqual([]);
    await expect(
      upsertType(
        ws,
        'starter-game',
        { id: 'y', is: 'piece', size: 10 },
        { file: '../outside.yaml' },
      ),
    ).rejects.toThrow(/outside the project/);
  });

  it('sets inventory entries and removes unused types', async () => {
    const ws = await open({ project: 'starter-game' });
    await expect(removeType(ws, 'starter-game', 'token')).rejects.toThrow(/out of the inventory/);
    const result = await setInventory(ws, 'starter-game', 'token', {
      entries: [{ count: 2, each: { color: ['blue', 'orange'] } }],
    });
    expect(result.count).toBe(4);
    expect(
      Object.values(ws.active.engine.state.objects).filter(
        (o) => o.kind === 'piece' && o.type === 'token',
      ),
    ).toHaveLength(4);

    await setInventory(ws, 'starter-game', 'token', { entries: [] });
    // The setup still places tokens, so removing the type is undone.
    await expect(removeType(ws, 'starter-game', 'token')).rejects.toThrow(/start\.yaml/);
    expect(ws.project('starter-game').types.token).toBeDefined();
    // Unless the steps that use it may leave the setup.
    await removeType(ws, 'starter-game', 'token', { fromSetups: true });
    expect(ws.project('starter-game').types.token).toBeUndefined();
    await upsertType(ws, 'starter-game', { id: 'spare', is: 'piece', size: 10 });
    await removeType(ws, 'starter-game', 'spare');
    expect(ws.project('starter-game').types.spare).toBeUndefined();
    await expect(
      setInventory(ws, 'starter-game', 'card', { entries: [{ count: 'many' }] }),
    ).rejects.toThrow(/inventory entry 1/);
  });

  it('adds image and data files', async () => {
    const ws = await open({ project: 'starter-game' });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
    expect(await addAsset(ws, 'starter-game', 'assets/icon.svg', { text: svg })).toEqual({
      file: 'assets/icon.svg',
      bytes: svg.length,
    });
    await expect(addAsset(ws, 'starter-game', 'notes.txt', { text: 'x' })).rejects.toThrow(
      /Assets must/,
    );
    await expect(addAsset(ws, 'starter-game', '../x.svg', { text: svg })).rejects.toThrow(
      /outside/,
    );
  });
});

describe('opening tables', () => {
  it('opens a table once when asked for it twice at the same time', async () => {
    const ws = await open();
    const [a, b] = await Promise.all([
      ws.table('starter-game', 'table-1'),
      ws.table('starter-game', 'table-1'),
    ]);
    expect(a).toBe(b);
  });
});

describe('closing idle tables', () => {
  const HOUR = 60 * 60 * 1000;
  const later = () => Date.now() + HOUR;

  /** The tables of the starter project that are open, by name. */
  async function openTables(ws: Workspace, ...names: string[]) {
    return Promise.all(names.map((name) => ws.table('starter-game', name)));
  }

  it('closes a table nobody watches, saved, and opens it afresh when asked for', async () => {
    const ws = await open();
    const [second] = await openTables(ws, 'second');
    second!.engine.dispatch({ type: 'move', ids: ['token.blue.1'], by: [5, 0] });

    await ws.closeIdleTables(HOUR / 2, later());
    expect(await ws.tables('starter-game')).toContain('second');
    const [reopened] = await openTables(ws, 'second');
    expect(reopened).not.toBe(second);
    // What was changed was saved when it closed.
    expect(reopened!.engine.state.objects).toEqual(second!.engine.state.objects);
  });

  it('keeps a table that is asked for while it is being cleaned up, and one with a passing prompt', async () => {
    const ws = await open();
    const [asked, waiting] = await openTables(ws, 'asked', 'waiting');
    waiting!.prompts.ask(
      {
        kind: 'choice',
        text: 'Allow?',
        options: [
          { id: 'y', label: 'Yes' },
          { id: 'n', label: 'No' },
        ],
      },
      ['host'],
      'Trayful',
      { passing: true },
    );
    const cleaning = ws.closeIdleTables(HOUR / 2, later());
    // The table is asked for during the save and not yet watched.
    await ws.table('starter-game', 'asked');
    await cleaning;
    expect((await openTables(ws, 'asked'))[0]).toBe(asked);
    expect((await openTables(ws, 'waiting'))[0]).toBe(waiting);
  });

  it('keeps the table agents play on and one someone watches, and spares a young one', async () => {
    const ws = await open();
    const [watched, idle] = await openTables(ws, 'watched', 'idle');
    const active = ws.active;
    const stop = watched!.subscribe(() => undefined);

    // Opened just now, so younger than the limit at the time asked.
    await ws.closeIdleTables(HOUR, Date.now() + HOUR / 2);
    expect(await openTables(ws, 'watched', 'idle')).toEqual([watched, idle]);

    await ws.closeIdleTables(HOUR / 2, later());
    expect((await openTables(ws, 'watched'))[0]).toBe(watched);
    expect((await openTables(ws, 'idle'))[0]).not.toBe(idle);
    expect(ws.active).toBe(active);

    // Once its last watcher has left, a table is idle from then on.
    stop();
    await ws.closeIdleTables(HOUR / 2, later());
    expect((await openTables(ws, 'watched'))[0]).not.toBe(watched);
  });

  it('keeps a table that is recording a playtest', async () => {
    const ws = await open();
    const [recording] = await openTables(ws, 'recording');
    await ws.startPlaytest(recording!);
    await ws.closeIdleTables(HOUR / 2, later());
    expect((await openTables(ws, 'recording'))[0]).toBe(recording);
    await recording!.playtests.end();
  });
});
