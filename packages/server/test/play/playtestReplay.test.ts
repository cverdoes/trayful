import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { toTableFile } from '@trayful/core';
import { afterEach, describe, expect, it } from 'vitest';
import { LimitError, type Growth } from '../../src/play/limits.js';
import { playtestFiles } from '../../src/play/playtestFiles.js';
import { readPlaytestLog } from '../../src/play/playtestReading.js';
import { PlaytestReplays } from '../../src/play/playtestReplay.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function scratchProject(): Promise<string> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-replay-')), 'game');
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

async function onlyId(dir: string): Promise<string> {
  const [log] = await playtestFiles(dir);
  return log!.id;
}

const DECK = 'deck:actions';
const replays = new PlaytestReplays();
const replayPlaytest = (dir: string, id: string, step: number) => replays.frame(dir, id, step);
const move = {
  type: 'command' as const,
  command: { type: 'move' as const, ids: ['coins'], by: [10, 0] as [number, number] },
};

describe('replaying a playtest', () => {
  it('rebuilds the table at every step, hands and all, as it was played', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    const { player: anna } = await ws.players.join('Anna', 'guest');
    const session = ws.active;
    const before = toTableFile(session.engine.state);
    await ws.startPlaytest(session, anna.id);
    session.handle(
      { type: 'command', command: { type: 'draw', from: DECK, count: 2, to: `hand:${anna.id}` } },
      anna.id,
    );
    session.handle(move, anna.id);
    session.handle(move, anna.id);
    session.handle({ type: 'undo' }, anna.id);
    const afterUndo = toTableFile(session.engine.state);
    session.handle({ type: 'redo' }, anna.id);
    session.handle({ type: 'reset' }, anna.id);
    session.handle(move, anna.id);
    const last = toTableFile(session.engine.state);
    await session.playtests.end();
    const id = await onlyId(dir);

    const start = await replayPlaytest(dir, id, 0);
    expect(start).toMatchObject({ id, step: 0, steps: 7, players: { [anna.id]: 'Anna' } });
    expect(start.state.objects).toEqual(before.objects);
    expect(start.components).toHaveProperty('action-card');

    const drawn = await replayPlaytest(dir, id, 1);
    const inHand = drawn.state.objects.filter((o) => o.kind === 'piece' && o.hand === anna.id);
    expect(inHand).toHaveLength(2);
    expect((await replayPlaytest(dir, id, 4)).state.objects).toEqual(afterUndo.objects);
    expect((await replayPlaytest(dir, id, 7)).state.objects).toEqual(last.objects);
    // A step past either end shows that end.
    expect(await replayPlaytest(dir, id, 99)).toMatchObject({ step: 7 });
    expect(await replayPlaytest(dir, id, -3)).toMatchObject({ step: 0 });

    // The timeline says which step shows the table right after each change.
    const reading = await readPlaytestLog(dir, id, { moves: true });
    expect(reading.timeline.filter((e) => e.kind === 'change').map((e) => e.step)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it('draws each step with the components as they were then', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    await ws.startPlaytest(ws.active);
    ws.active.handle(move);
    const cards = path.join(dir, 'library', 'cards.yaml');
    await writeFile(
      cards,
      (await readFile(cards, 'utf8')).replace('name: Action card', 'name: Action'),
    );
    await ws.reload('game');
    ws.active.handle(move);
    await ws.active.playtests.end();
    const id = await onlyId(dir);

    expect((await replayPlaytest(dir, id, 1)).components['action-card']).toMatchObject({
      name: 'Action card',
    });
    expect((await replayPlaytest(dir, id, 2)).components['action-card']).toMatchObject({
      name: 'Action',
    });
  });

  it('goes on across a restart, and opens only once the playtest has ended', async () => {
    const dir = await scratchProject();
    let ws = await open(dir);
    await ws.startPlaytest(ws.active);
    ws.active.handle(move);
    const id = await onlyId(dir);
    await expect(replayPlaytest(dir, id, 0)).rejects.toThrow('once it has ended');
    await ws.close();

    ws = await open(dir);
    ws.active.handle(move);
    const last = toTableFile(ws.active.engine.state);
    await ws.active.playtests.end();
    expect((await replayPlaytest(dir, id, 2)).state.objects).toEqual(last.objects);
    await expect(replayPlaytest(dir, 'nope', 0)).rejects.toThrow('There is no playtest "nope".');
  });

  it('stops at a logged command it cannot read, as it would refuse one from a browser', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    await ws.startPlaytest(ws.active);
    ws.active.handle(move);
    await ws.active.playtests.end();
    const [log] = await playtestFiles(dir);
    const text = await readFile(log!.file, 'utf8');
    await writeFile(log!.file, text.replace('"ids":["coins"]', '"ids":"coins"'));
    await expect(replayPlaytest(dir, log!.id, 1)).rejects.toThrow(
      'The replay cannot follow step 1: The "move" command is not right: ids: expected array',
    );
  });

  it('asks the limits before it rebuilds a log, but not for one it already holds', async () => {
    const dir = await scratchProject();
    const ws = await open(dir);
    await ws.startPlaytest(ws.active);
    ws.active.handle(move);
    await ws.active.playtests.end();
    const id = await onlyId(dir);
    const asked: Growth[] = [];
    let allowed = false;
    const limited = new PlaytestReplays(() => (growth) => {
      asked.push(growth);
      return allowed ? undefined : 'Replays are off in this space.';
    });

    await expect(limited.frame(dir, id, 0)).rejects.toThrow(LimitError);
    expect(asked).toEqual([{ kind: 'replay', project: 'game', bytes: expect.any(Number) }]);
    expect((asked[0] as { bytes: number }).bytes).toBeGreaterThan(0);

    allowed = true;
    await limited.frame(dir, id, 0);
    await limited.frame(dir, id, 1);
    // The second step came from the replay it kept, so nobody was asked.
    expect(asked).toHaveLength(2);
  });
});
