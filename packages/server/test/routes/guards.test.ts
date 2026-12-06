import { existsSync } from 'node:fs';
import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type RunningServer } from '../../src/server.js';
import { examplePath } from '../paths.js';
import { openSocket } from '../sockets.js';

/** Requests that arrive through a tunnel, as a guest's do. */
const REMOTE = { 'x-forwarded-for': '203.0.113.9' };

let dir: string;
let server: RunningServer;
let project: string;

beforeEach(async () => {
  dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-guards-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  server = await startServer({ projectDir: dir, port: 0, appDir: path.join(dir, 'no-app') });
  project = server.session.projectId;
});

afterEach(() => server.close());

/** Joins a table as a guest through an invite link, and returns their cookie header. */
async function guestOf(table = 'table-1'): Promise<string> {
  const { token } = await server.workspace.players.invite(project, table);
  const invite = await fetch(`${server.url}/join/${token}`, {
    headers: REMOTE,
    redirect: 'manual',
  });
  const inviteCookie = invite.headers.get('set-cookie')!.split(';')[0]!;
  const join = await fetch(`${server.url}/api/join`, {
    method: 'POST',
    headers: { ...REMOTE, cookie: inviteCookie, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Eve' }),
  });
  return `${inviteCookie}; ${join.headers.get('set-cookie')!.split(';')[0]}`;
}

/** The HTTP status a socket opened at `route` was turned away with, or 101 if it opened. */
function socketStatus(route: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`${server.url.replace('http', 'ws')}${route}`, { headers });
    socket.once('open', () => {
      socket.close();
      resolve(101);
    });
    socket.once('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
  });
}

describe('the access guards', () => {
  // Fastify decodes an address before it picks a route, so `/w%73` is the socket.
  it('guard the route reached, however its address is spelled', async () => {
    const get = (route: string) => fetch(`${server.url}${route}`, { headers: REMOTE });
    expect((await get('/api/tabl%65')).status).toBe(403);
    expect((await get('/api/projec%74')).status).toBe(403);
    expect((await get(`/project-file%73/${project}/assets/card-back.svg`)).status).toBe(403);
    expect(await socketStatus('/w%73', REMOTE)).toBe(403);
    expect(await socketStatus('/w%73?table=made-up', REMOTE)).toBe(403);
    expect(await server.workspace.tables(project)).not.toContain('made-up');
  });

  it('keep a guest to their own table, however its address is spelled', async () => {
    await server.workspace.duplicateTable(project, 'table-1', 'other');
    const headers = { ...REMOTE, cookie: await guestOf() };
    const get = (route: string) => fetch(`${server.url}${route}`, { headers });
    expect((await get('/api/tabl%65?table=table-1')).status).toBe(200);
    expect((await get('/api/tabl%65?table=other')).status).toBe(403);
    expect(await socketStatus('/w%73?table=table-1', headers)).toBe(101);
    expect(await socketStatus('/w%73?table=other', headers)).toBe(403);
    expect(await socketStatus('/w%73?table=new-one', headers)).toBe(403);
  });

  // Another program's page on this computer, such as a development server on its own port.
  it('treat a page on another local port as another website', async () => {
    const own = new URL(server.url);
    const asked = (origin: string, extra: Record<string, string> = {}) =>
      server.app.inject({
        method: 'POST',
        url: '/api/tables',
        headers: { origin, host: own.host, ...extra },
        payload: { name: `from-${new URL(origin).port}` },
      });
    expect((await asked('http://localhost:9999')).statusCode).toBe(403);
    expect((await asked(`http://${own.host}`)).statusCode).toBe(200);
    // The Vite development server proxies without changing the address, so it passes.
    const vite = await asked('http://localhost:5173', { host: 'localhost:5173' });
    expect(vite.statusCode).toBe(200);

    const components = await server.app.inject({
      url: '/api/components',
      headers: { origin: 'http://localhost:9999', host: own.host },
    });
    expect(components.statusCode).toBe(403);
    const mcp = await server.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { origin: 'http://localhost:9999', host: own.host },
      payload: {},
    });
    expect(mcp.statusCode).toBe(403);
    const socket = new WebSocket(`${server.url.replace('http', 'ws')}/ws`, {
      origin: 'http://localhost:9999',
    });
    const code = await new Promise<number>((resolve) => socket.once('close', resolve));
    expect(code).toBe(1008);
  });
});

/** A message of about `bytes` bytes that the table answers with an error once read. */
function bigMessage(bytes: number): string {
  return JSON.stringify({ type: 'snapshot', id: 'none', png: 'A'.repeat(bytes) });
}

describe('the limits on what others may send', () => {
  it('close a guest socket that sends a huge message, and let the host send pictures', async () => {
    const guest = await openSocket(server.url, undefined, {
      ...REMOTE,
      cookie: await guestOf(),
    });
    await guest.nextOf('state');
    const closed = new Promise<number>((resolve) => guest.socket.once('close', resolve));
    guest.socket.send(bigMessage(1024 * 1024));
    expect(await closed).toBe(1009);

    const host = await openSocket(server.url);
    await host.nextOf('state');
    host.socket.send(bigMessage(2 * 1024 * 1024));
    host.socket.send('not json');
    expect(await host.nextOf('error')).toMatchObject({ message: 'Messages must be JSON.' });
    host.socket.close();
  });

  it('keep playtests to the host', async () => {
    const headers = { ...REMOTE, cookie: await guestOf() };
    const json = { ...headers, 'content-type': 'application/json', origin: server.url };
    const start = await fetch(`${server.url}/api/playtest/start`, {
      method: 'POST',
      headers: json,
      body: '{}',
    });
    expect(await start.json()).toEqual({ error: 'Only the host can do that.' });
    const list = await fetch(`${server.url}/api/playtests`, { headers });
    expect(await list.json()).toEqual({ error: 'Only the host can do that.' });
    expect(server.session.playtests.current).toBeUndefined();
  });

  it("keep the project's files and setups to the host", async () => {
    const guest = { ...REMOTE, cookie: await guestOf() };
    const json = { 'content-type': 'application/json', origin: server.url };
    const calls: [string, string, unknown?][] = [
      ['GET', '/api/project-files'],
      ['GET', '/api/project-file%73/text?file=trayful.yaml'],
      ['PUT', '/api/project-files/text?file=trayful.yaml', { text: 'name: Mine' }],
      ['POST', '/api/setups/2-player/rename', { to: 'Mine' }],
      ['DELETE', '/api/setups/2-player'],
      ['PUT', '/api/default-setup', { setup: null }],
      ['PUT', '/api/tray/card', { entries: [], fromSetups: true }],
    ];
    for (const headers of [guest, REMOTE]) {
      for (const [method, route, body] of calls) {
        const response = await fetch(`${server.url}${route}`, {
          method,
          headers: body === undefined ? headers : { ...headers, ...json },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        expect([401, 403]).toContain(response.status);
      }
    }
    expect(server.workspace.project(project).manifest.setup).toBe('2-player');
    expect(existsSync(path.join(dir, 'setups/2-player.yaml'))).toBe(true);
  });

  it('refuse a project file path that is not one of its YAML files', async () => {
    const read = (file: string) =>
      fetch(`${server.url}/api/project-files/text?file=${encodeURIComponent(file)}`);
    expect((await read('trayful.yaml')).status).toBe(200);
    for (const file of ['../game/trayful.yaml', 'tables/table-1.json', '/etc/passwd']) {
      const response = await read(file);
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain(dir);
    }
  });

  it('never make a table for a guest, even one they were invited to', async () => {
    await server.workspace.duplicateTable(project, 'table-1', 'second');
    const cookie = await guestOf('second');
    await server.workspace.deleteTable(project, 'second');
    const table = await fetch(`${server.url}/api/table?table=second`, {
      headers: { ...REMOTE, cookie },
    });
    expect(table.status).toBe(400);
    expect(existsSync(path.join(dir, 'tables', 'second.json'))).toBe(false);
    expect(await server.workspace.tables(project)).not.toContain('second');
  });
});
