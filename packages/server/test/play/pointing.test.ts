import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ServerMessage, TableState } from '@trayful/core';
import { afterEach, describe, expect, it } from 'vitest';
import { Pointing } from '../../src/play/pointing.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const table: TableState = {
  format: 'trayful/1',
  table: 't',
  seed: 1,
  rng: 1,
  surfaces: [{ id: 'red', name: 'Red' }],
  objects: {},
};

/** A pointing that keeps what it tells everyone. */
function pointing(): { told: ServerMessage[]; point: Pointing['point'] } {
  const told: ServerMessage[] = [];
  const it = new Pointing((message) => told.push(message));
  return { told, point: (...args) => it.point(...args) };
}

describe('pointing at a spot', () => {
  it('tells everyone who pointed where, on the Centre or a surface', () => {
    const { told, point } = pointing();
    point('ann', { at: [10, 20] }, table, 0);
    point('bo', { at: [1, 2], surface: 'red' }, table, 0);
    expect(told).toEqual([
      { type: 'pointed', player: 'ann', at: [10, 20] },
      { type: 'pointed', player: 'bo', at: [1, 2], surface: 'red' },
    ]);
  });

  it('drops points that come too quickly from one player', () => {
    const { told, point } = pointing();
    for (const [who, at] of [
      ['ann', 1000],
      ['ann', 1050],
      ['bo', 1050],
      ['ann', 1200],
    ] as const)
      point(who, { at: [0, 0] }, table, at);
    expect(told.map((m) => (m.type === 'pointed' ? m.player : ''))).toEqual(['ann', 'bo', 'ann']);
  });

  it('refuses spectators, spots that are not two numbers, and surfaces the table lacks', () => {
    const { told, point } = pointing();
    expect(() => point(undefined, { at: [0, 0] }, table)).toThrow('Join the table');
    for (const at of [undefined, [1], [1, 2, 3], ['1', 2], [Number.NaN, 0], [1e9, 0]])
      expect(() => point('ann', { at }, table)).toThrow('`at`');
    expect(() => point('ann', { at: [0, 0], surface: 7 }, table)).toThrow('`surface`');
    expect(() => point('ann', { at: [0, 0], surface: 'blue' }, table)).toThrow('no surface "blue"');
    expect(told).toEqual([]);
  });
});

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

describe('a point at the table', () => {
  it('reaches everyone watching, and changes nothing', async () => {
    const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-point-')), 'game');
    await cp(examplePath('harvest-moon'), dir, {
      recursive: true,
      filter: (src) => path.basename(src) !== 'tables',
    });
    workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
    const { player: anna } = await workspace.players.join('Anna', 'guest');
    const heard: ServerMessage[] = [];
    workspace.active.subscribe((message) => heard.push(message));
    const before = workspace.active.engine.state;
    expect(workspace.active.handle({ type: 'point', at: [5, 6] }, anna.id)).toBeUndefined();
    expect(heard).toContainEqual({ type: 'pointed', player: anna.id, at: [5, 6] });
    expect(workspace.active.engine.state).toBe(before);
    expect(workspace.active.handle({ type: 'point', at: [5, 6] })).toMatchObject({
      type: 'error',
      message: expect.stringContaining('Join the table') as unknown,
    });
  });
});
