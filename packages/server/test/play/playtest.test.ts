import {
  appendFile,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PlaytestLine } from '@trayful/formats';
import { afterEach, describe, expect, it } from 'vitest';
import { LimitError } from '../../src/play/limits.js';
import { nextPlaytestId, playtestFiles, readPlaytest } from '../../src/play/playtestFiles.js';
import { summarize } from '../../src/play/playtestReading.js';
import { projectFingerprint } from '../../src/play/projectFiles.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

/** A copy of Harvest Moon, without its saved tables. */
async function scratchProject(): Promise<string> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-playtest-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  return dir;
}

async function open(dir: string): Promise<Workspace> {
  workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  return workspace;
}

/** The lines of the project's only log. */
async function onlyLog(dir: string): Promise<PlaytestLine[]> {
  const [log] = await playtestFiles(dir);
  return readPlaytest(log!.file);
}

const move = (ids: string[]) => ({
  type: 'command' as const,
  command: { type: 'move' as const, ids, by: [10, 0] as [number, number] },
});

describe('recording a playtest', () => {
  it('writes what was played, every change and the end, then gives the log its finished name', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    const session = ws.active;

    const playtest = await ws.startPlaytest(session, anna.id);
    expect(existsSync(path.join(dir, 'playtests', `${playtest.id}.recording.jsonl`))).toBe(true);
    session.handle(move(['coins']), anna.id);
    session.handle({ type: 'undo' }, anna.id);
    const ended = await session.playtests.end(anna.id);

    expect(ended).toMatchObject({ id: playtest.id, changes: 2 });
    expect(existsSync(path.join(dir, 'playtests', `${playtest.id}.jsonl`))).toBe(true);
    const lines = await onlyLog(dir);
    // Anna played, so she is asked the questions at the end, recorded just before it.
    expect(lines.map((l) => l.kind)).toEqual(['start', 'change', 'change', 'questions', 'end']);
    expect(lines[0]).toMatchObject({
      format: 'trayful-playtest/1',
      project: { id: 'game', name: 'Harvest Moon' },
      table: 'table-1',
      by: anna.id,
      fingerprint: await projectFingerprint(dir),
    });
    expect(lines[0]).toHaveProperty('state.objects');
    expect(lines[0]).toHaveProperty('components.action-card');
    expect(lines[1]).toMatchObject({
      change: 'apply',
      player: anna.id,
      name: 'Anna',
      command: { type: 'move', ids: ['coins'] },
    });
    // An undo is replayed from the history, so it needs no command.
    expect(lines[2]).toMatchObject({ change: 'undo', player: anna.id });
    expect(lines[2]).not.toHaveProperty('command');
    expect(lines[4]).toMatchObject({ kind: 'end', by: anna.id, changes: 2 });
  });

  it('runs one playtest at a time, and says when there is none to end', async () => {
    const ws = await open(await scratchProject());
    const playtest = await ws.startPlaytest(ws.active);
    await expect(ws.startPlaytest(ws.active)).rejects.toThrow(
      `A playtest is already running at this table: ${playtest.id}.`,
    );
    await ws.active.playtests.end();
    await expect(ws.active.playtests.end()).rejects.toThrow('No playtest is running');
  });

  it('notes who comes and goes, and keeps a whole new table when someone starts over', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active);
    const leave = ws.active.subscribe(() => undefined, anna.id);
    leave();
    ws.active.handle({ type: 'reset' }, anna.id);
    await ws.active.playtests.end();

    const lines = await onlyLog(dir);
    expect(lines.slice(1, 3)).toMatchObject([
      { kind: 'joined', player: anna.id, name: 'Anna' },
      { kind: 'left', player: anna.id, name: 'Anna' },
    ]);
    expect(lines[3]).toMatchObject({ kind: 'change', command: { type: 'replace' } });
    expect(lines[3]).toHaveProperty('state.objects');
  });

  it('records a new version of the components when the files change during play', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    await ws.startPlaytest(ws.active);
    // Reloading files that did not change is no new version.
    await ws.reload('game');
    const cards = path.join(dir, 'library', 'cards.yaml');
    await writeFile(
      cards,
      (await readFile(cards, 'utf8')).replace('name: Action card', 'name: Action'),
    );
    await ws.reload('game');
    await ws.active.playtests.end();

    const changed = (await onlyLog(dir)).filter((l) => l.kind === 'project-changed');
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ fingerprint: await projectFingerprint(dir) });
    expect(Object.keys(changed[0]!.components)).toEqual(['action-card']);
  });

  it('goes on after a restart, noting the gap', async () => {
    const dir = await scratchProject();
    let ws = await open(dir);
    const playtest = await ws.startPlaytest(ws.active);
    ws.active.handle(move(['coins']));
    await ws.close();

    ws = await open(dir);
    expect(ws.active.playtests.current?.id).toBe(playtest.id);
    ws.active.handle(move(['coins']));
    expect(await ws.active.playtests.end()).toMatchObject({ changes: 2 });
    expect((await onlyLog(dir)).map((l) => l.kind)).toEqual([
      'start',
      'change',
      'resumed',
      'change',
      'end',
    ]);
  });

  it('ends a playtest when its table is deleted, and keeps the log', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const other = await ws.table('game', 'other');
    await ws.startPlaytest(other);
    await ws.deleteTable('game', 'other');
    const [log] = await playtestFiles(dir);
    expect(log).toMatchObject({ recording: false });
  });

  it('asks the limits first', async () => {
    const ws = await open(await scratchProject());
    ws.limits = (growth) => (growth.kind === 'playtest' ? 'No playtests on this plan.' : undefined);
    await expect(ws.startPlaytest(ws.active)).rejects.toThrow(LimitError);
    expect(ws.active.playtests.current).toBeUndefined();
  });
});

describe('notes during a playtest', () => {
  it('are written after the latest change, about pieces that exist, and counted', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active);
    const heard: unknown[] = [];
    ws.active.subscribe((message) => heard.push(message), anna.id);
    ws.active.handle(move(['coins']), anna.id);
    const note = {
      type: 'note' as const,
      text: '  Coins run out  ',
      about: ['coins', 'nope', 'constructor'],
    };
    expect(ws.active.handle(note, anna.id)).toBeUndefined();
    expect(heard).toContainEqual({
      type: 'playtest',
      playtest: expect.objectContaining({ notes: 1 }) as unknown,
    });
    await ws.active.playtests.end();

    const lines = await onlyLog(dir);
    expect(lines.find((l) => l.kind === 'note')).toMatchObject({
      player: anna.id,
      name: 'Anna',
      text: 'Coins run out',
      about: ['coins'],
      after: 1,
    });
    expect(summarize('x', lines)).toMatchObject({ notes: 1 });
  });

  it('say why one is not kept', async () => {
    const ws = await open(await scratchProject());
    const { player: anna } = await ws.players.join('Anna', 'guest');
    const note = (text: unknown, player?: string) =>
      ws.active.handle({ type: 'note', text } as never, player);
    expect(note('Early', anna.id)).toMatchObject({ message: /only while a playtest runs/ });
    await ws.startPlaytest(ws.active);
    expect(note('Who am I?')).toMatchObject({ message: 'Join the table to add a note.' });
    expect(note('   ', anna.id)).toMatchObject({ message: 'Write something in the note.' });
    expect(note('x'.repeat(501), anna.id)).toMatchObject({ message: /at most 500/ });
    expect(note(42, anna.id)).toMatchObject({ message: 'A note needs its text.' });
    expect(ws.active.playtests.current?.status.notes).toBe(0);
  });

  it('are counted again after a restart', async () => {
    const dir = await scratchProject();
    let ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active);
    ws.active.handle({ type: 'note', text: 'One' }, anna.id);
    await ws.close();
    ws = await open(dir);
    expect(ws.active.playtests.current?.status.notes).toBe(1);
  });
});

describe('playtest logs', () => {
  it('number the playtests of a table each day', () => {
    const day = new Date(2026, 10, 30, 12);
    const taken = ['2026-11-30-table-1-1', '2026-11-30-table-1-2', '2026-11-30-table-1-x-1'].map(
      (id) => ({ id, file: '', recording: false }),
    );
    expect(nextPlaytestId(taken, 'table-1', day)).toBe('2026-11-30-table-1-3');
    expect(nextPlaytestId(taken, 'table-1-x', day)).toBe('2026-11-30-table-1-x-2');
    expect(nextPlaytestId([], 'table-1', day)).toBe('2026-11-30-table-1-1');
  });

  it('skip a last line cut short, and sum up who played and how much', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    await ws.startPlaytest(ws.active);
    ws.active.subscribe(() => undefined, anna.id);
    ws.active.handle(move(['coins']), anna.id);
    await ws.active.playtests.current!.flush();
    const [log] = await playtestFiles(dir);
    await appendFile(log!.file, '{"kind":"change","at":"2026-');

    const summary = summarize(log!.id, await readPlaytest(log!.file));
    expect(summary).toMatchObject({ recording: true, changes: 1, projectChanges: 0 });
    expect(summary.players).toContain('Anna');
  });

  it('are not part of what defines the project', async () => {
    const dir = await scratchProject();
    const before = await projectFingerprint(dir);
    await workspaceWithLog(dir);
    expect(await projectFingerprint(dir)).toBe(before);
    await appendFile(path.join(dir, 'assets.yaml'), '# edited\n');
    expect(await projectFingerprint(dir)).not.toBe(before);
  });
});

/** Records a short playtest in a project, leaving a log in `playtests/`. */
async function workspaceWithLog(dir: string): Promise<void> {
  const ws = await open(dir);
  await ws.startPlaytest(ws.active);
  ws.active.handle(move(['coins']));
  await ws.active.playtests.end();
}

describe('a log that cannot be read', () => {
  it('never keeps its table from opening', async () => {
    const dir = await scratchProject();
    await mkdir(path.join(dir, 'playtests'), { recursive: true });
    await writeFile(path.join(dir, 'playtests', 'broken.recording.jsonl'), 'not json\n');
    const ws = await open(dir);
    expect(ws.active.playtests.current).toBeUndefined();
  });
});

describe('a playtests folder or log that is a link', () => {
  it('is never written through, or read as a log', async () => {
    const dir = await scratchProject();
    const elsewhere = await mkdtemp(path.join(os.tmpdir(), 'trayful-elsewhere-'));
    await writeFile(path.join(elsewhere, 'notes.txt'), 'keep\n');
    await mkdir(path.join(dir, 'playtests'));
    await symlink(
      path.join(elsewhere, 'notes.txt'),
      path.join(dir, 'playtests', 'x.recording.jsonl'),
    );
    expect(await playtestFiles(dir)).toEqual([]);

    await rm(path.join(dir, 'playtests'), { recursive: true });
    await symlink(elsewhere, path.join(dir, 'playtests'));
    const ws = await open(dir);
    await expect(ws.startPlaytest(ws.active)).rejects.toThrow(/link to another place/);
    expect(await readdir(elsewhere)).toEqual(['notes.txt']);
    expect(await readFile(path.join(elsewhere, 'notes.txt'), 'utf8')).toBe('keep\n');
  });
});
