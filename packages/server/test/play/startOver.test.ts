import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { handCounts } from '@trayful/core';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

async function open(): Promise<Workspace> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-start-over-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  return workspace;
}

describe('starting a table over', () => {
  it('sets it up with the setup it was made from, not the default', async () => {
    const ws = await open();
    const farms = await ws.table(ws.active.projectId, 'farms', { setup: '2-player-farms' });
    expect(farms.engine.state.surfaces?.map((s) => s.id)).toEqual(['red', 'green']);
    farms.handle({ type: 'reset' });
    expect(farms.engine.state.setup).toEqual({ name: '2-player-farms', players: 2 });
    expect(farms.engine.state.surfaces?.map((s) => s.id)).toEqual(['red', 'green']);
  });

  it('lays a table made without a setup out in rows again, unless told otherwise', async () => {
    const ws = await open();
    const rows = await ws.table(ws.active.projectId, 'rows', { setup: false });
    rows.handle({ type: 'reset' });
    expect(rows.engine.state.setup).toBe(false);
    rows.handle({ type: 'reset', setup: '2-player' });
    expect(rows.engine.state.setup).toEqual({ name: '2-player' });
  });

  it('turns away a count that is not a whole number, which would be saved with the table', async () => {
    const ws = await open();
    const odd = ws.active.handle({ type: 'reset', setup: '2-player-farms', players: 2.5 });
    expect(odd).toMatchObject({ type: 'error', message: expect.stringContaining('2.5') });
    expect(ws.active.engine.state.setup).toEqual({ name: '2-player' });
  });

  it('tells the browser each setup by id and display name', async () => {
    const ws = await open();
    expect(ws.active.view().setups).toEqual(
      expect.arrayContaining([
        { id: '2-player', name: 'Two players' },
        { id: '2-player-farms', name: 'Two players, own farms', players: { min: 2, max: 2 } },
      ]),
    );
  });
});

describe('a table untouched since its setup', () => {
  it('stays so while players sit down, until something else happens', async () => {
    const ws = await open();
    const fresh = await ws.table(ws.active.projectId, 'fresh', { setup: '2-player-farms' });
    const untouched = () => (fresh.stateMessage() as { untouched?: boolean }).untouched === true;
    expect(untouched()).toBe(true);
    const { player: ann } = await ws.players.join('Ann', 'guest');
    const sat = fresh.handle({
      type: 'command',
      command: { type: 'sit', surface: 'red', player: ann.id },
    });
    expect(sat).toBeUndefined();
    expect(untouched()).toBe(true);
    const rolled = fresh.handle({ type: 'command', command: { type: 'roll', id: 'd6.1' } });
    expect(rolled).toBeUndefined();
    expect(untouched()).toBe(false);
    fresh.handle({ type: 'reset' });
    expect(untouched()).toBe(true);
    fresh.handle({ type: 'undo' });
    expect(untouched()).toBe(false);
  });

  it('is not known for a table read back from its file', async () => {
    const ws = await open();
    expect((ws.active.stateMessage() as { untouched?: boolean }).untouched).toBe(true);
    const dir = ws.active.project.dir;
    await ws.active.save();
    await ws.close();
    workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
    expect((workspace.active.stateMessage() as { untouched?: boolean }).untouched).toBeUndefined();
  });
});

describe('the examples set up for seats', () => {
  it('leaves two action cards waiting at each farm for whoever sits there', async () => {
    const ws = await open();
    const farms = await ws.table(ws.active.projectId, 'farms', { setup: '2-player-farms' });
    const hands = () => handCounts(farms.engine.state);
    expect(hands()).toEqual({ 'seat:red': 2, 'seat:green': 2 });
    expect(farms.engine.state.objects['worker.green.1']?.surface).toBe('green');
    const { player: ann } = await ws.players.join('Ann', 'guest');
    const sat = farms.handle({
      type: 'command',
      command: { type: 'sit', surface: 'red', player: ann.id },
    });
    expect(sat).toBeUndefined();
    expect(hands()).toEqual({ [ann.id]: 2, 'seat:green': 2 });
  });

  it('puts a sheet at each seat in play and the spare one in the box', async () => {
    const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-any-count-')), 'game');
    await cp(examplePath('roll-and-write'), dir, { recursive: true });
    workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
    const ws = workspace;
    const solo = await ws.table(ws.active.projectId, 'solo', { setup: 'any-count' });
    const on = (id: string) => solo.engine.state.objects[id]?.surface;
    expect([on('sheet.1'), on('sheet.2')]).toEqual(['first', 'box']);
    solo.handle({ type: 'reset', players: 2 });
    expect([on('sheet.1'), on('sheet.2')]).toEqual(['first', 'second']);
  });
});
