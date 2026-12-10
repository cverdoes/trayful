import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../../src/server.js';
import { examplePath } from '../paths.js';
import { openSocket } from '../sockets.js';

let server: RunningServer;

beforeEach(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-playtests-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  server = await startServer({ projectDir: dir, port: 0, appDir: path.join(dir, 'no-app') });
});

afterEach(() => server.close());

const post = (route: string, body: unknown = {}) =>
  fetch(`${server.url}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const get = async (route: string) => (await fetch(`${server.url}${route}`)).json();

describe('the host playtests', () => {
  it('start and end at a table, telling everyone there', async () => {
    const table = await openSocket(server.url);
    await table.nextOf('state');

    const started = (await (await post('/api/playtest/start')).json()) as { id: string };
    expect(started.id).toMatch(/-table-1-1$/);
    const running = await table.nextOf('playtest');
    expect(running.playtest).toMatchObject({ id: started.id });
    expect(Date.parse(running.playtest!.started)).not.toBeNaN();

    // Someone who comes to the table while it runs is told at once.
    const late = await openSocket(server.url);
    expect((await late.nextOf('playtest')).playtest?.id).toBe(started.id);

    const again = await post('/api/playtest/start');
    expect(again.status).toBe(400);
    expect(await again.json()).toEqual({
      error: `A playtest is already running at this table: ${started.id}.`,
    });

    expect(await (await post('/api/playtest/end')).json()).toEqual({ id: started.id, changes: 0 });
    expect(await table.nextOf('playtest')).toEqual({ type: 'playtest' });
    expect((await post('/api/playtest/end')).status).toBe(400);
    table.socket.close();
    late.socket.close();
  });

  it('list the logs, and read one back with every change', async () => {
    const { id } = (await (await post('/api/playtest/start')).json()) as { id: string };
    server.session.handle({
      type: 'command',
      command: { type: 'move', ids: ['coins'], by: [10, 0] },
    });
    await post('/api/playtest/end');

    expect(await get('/api/playtests')).toMatchObject({
      playtests: [{ id, recording: false, changes: 1 }],
    });
    const reading = (await get(`/api/playtests/${id}`)) as { timeline: { kind: string }[] };
    expect(reading.timeline.map((t) => t.kind)).toEqual(['change', 'questions', 'end']);
    const missing = await fetch(`${server.url}/api/playtests/nope`);
    expect(missing.status).toBe(400);
  });

  it('replay a playtest that has ended, to the host only', async () => {
    const { id } = (await (await post('/api/playtest/start')).json()) as { id: string };
    server.session.handle({
      type: 'command',
      command: { type: 'move', ids: ['coins'], by: [10, 0] },
    });
    expect((await fetch(`${server.url}/api/playtests/${id}/replay?step=1`)).status).toBe(400);
    await post('/api/playtest/end');

    expect(await get(`/api/playtests/${id}/replay?step=1`)).toMatchObject({
      id,
      step: 1,
      steps: 1,
      state: { objects: expect.any(Array) as unknown },
    });
    expect(await get(`/api/playtests/${id}/replay?step=oops`)).toMatchObject({ step: 0 });
    const guest = await fetch(`${server.url}/api/playtests/${id}/replay`, {
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
    expect(guest.status).toBe(403);
  });
  it('delete a playtest that has ended, to the host only', async () => {
    const { id } = (await (await post('/api/playtest/start')).json()) as { id: string };
    const remove = (headers: Record<string, string> = {}, which = id) =>
      fetch(`${server.url}/api/playtests/${which}`, { method: 'DELETE', headers });

    const recording = await remove();
    expect(recording.status).toBe(400);
    expect(await recording.json()).toEqual({ error: 'End the playtest before you delete it.' });
    await post('/api/playtest/end');
    expect(await get(`/api/playtests/${id}/replay`)).toMatchObject({ id });

    expect((await remove({ 'x-forwarded-for': '203.0.113.9' })).status).toBe(403);
    expect(await (await remove()).json()).toEqual({ id });
    expect(await get('/api/playtests')).toEqual({ playtests: [] });
    expect((await fetch(`${server.url}/api/playtests/${id}/replay`)).status).toBe(400);
    expect((await remove()).status).toBe(400);
    expect((await remove({}, '..%2Ftrayful.yaml')).status).toBe(400);
  });

  it('keep turns only while one records, and stop them when it ends', async () => {
    const { session } = server;
    const start = () => session.act(undefined, { type: 'setTurn', everyone: true });
    expect(start).toThrow(/start a playtest first/);
    await post('/api/playtest/start');
    start();
    expect(session.engine.state.turn).toEqual({ round: 1 });
    await post('/api/playtest/end');
    expect(session.engine.state.turn).toBeUndefined();
    const { playtests } = (await get('/api/playtests')) as { playtests: { turns?: unknown }[] };
    expect(playtests[0]!.turns).toEqual({ rounds: 1, players: [] });
  });

  it('throw a recording away, to the host only, keeping the table as it is', async () => {
    const remote = { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' };
    await post('/api/playtest/start');
    server.session.act(undefined, { type: 'setTurn', everyone: true });
    server.session.act(undefined, { type: 'shuffle', id: 'deck:actions' });
    const shuffled = server.session.engine.state.objects['deck:actions'];
    const refused = await fetch(`${server.url}/api/playtest/discard`, {
      method: 'POST',
      headers: remote,
      body: '{}',
    });
    expect(refused.status).toBe(403);
    expect((await post('/api/playtest/discard')).status).toBe(200);
    expect(await get('/api/playtests')).toEqual({ playtests: [] });
    expect(server.session.playtests.current).toBeUndefined();
    expect(server.session.engine.state.turn).toBeUndefined();
    expect(server.session.engine.state.objects['deck:actions']).toBe(shuffled);
    expect((await post('/api/playtest/discard')).status).toBe(400);
  });
});
