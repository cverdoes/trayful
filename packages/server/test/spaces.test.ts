import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { FastifyRequest } from 'fastify';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { Workspace } from '../src/projects/workspace.js';
import { startServer, type RunningServer } from '../src/server.js';
import { NO_SPACE, openSpace, type Space } from '../src/space.js';
import { examplePath } from './paths.js';

let server: RunningServer | undefined;
let workspaces: Workspace[] = [];

afterEach(async () => {
  await server?.close();
  await Promise.all(workspaces.map((workspace) => workspace.close()));
  server = undefined;
  workspaces = [];
});

/** A space of its own, holding a copy of an example under the given folder name. */
async function spaceWith(example: string, folder: string): Promise<Space> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-spaces-')), folder);
  await cp(examplePath(example), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  const workspace = await Workspace.open(dir, { watch: false });
  workspaces.push(workspace);
  return openSpace(workspace);
}

/** A server with no folder of its own, whose requests name their space in a header. */
async function serveSpaces(spaces: Record<string, Space>, asked: string[] = []) {
  const spaceOf = (request: FastifyRequest) => {
    const name = String(request.headers['x-space']);
    asked.push(name);
    return spaces[name];
  };
  server = await startServer({
    port: 0,
    appDir: path.join(os.tmpdir(), 'no-app'),
    extensions: [{ spaces: () => spaceOf }],
  });
  return server;
}

const asSpace = (name: string, init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: { ...(init.headers as Record<string, string>), 'x-space': name },
});

async function projectIds(space: string): Promise<string[]> {
  const reply = await fetch(`${server!.url}/api/projects`, asSpace(space));
  return ((await reply.json()) as { id: string }[]).map((project) => project.id);
}

describe('a server with no folder of its own', () => {
  it('serves each request from the space its extension finds', async () => {
    await serveSpaces({
      alice: await spaceWith('harvest-moon', 'alice-game'),
      bob: await spaceWith('starter', 'bob-game'),
    });
    expect(await projectIds('alice')).toEqual(['alice-game']);
    expect(await projectIds('bob')).toEqual(['bob-game']);
  });

  it('answers a request for no space with a 404, before any route or guard runs', async () => {
    await serveSpaces({ alice: await spaceWith('starter', 'alice-game') });
    const get = await fetch(`${server!.url}/api/projects`, asSpace('nobody'));
    expect(get.status).toBe(404);
    expect(((await get.json()) as { error: string }).error).toBe(NO_SPACE);
    // A change from no origin would be refused by the guards, so a 404 shows this came first.
    const post = await fetch(
      `${server!.url}/api/projects`,
      asSpace('nobody', { method: 'POST', body: '{}' }),
    );
    expect(post.status).toBe(404);
    for (const route of ['/', '/mcp', '/ws', '/api/me', '/nothing-here']) {
      expect((await fetch(`${server!.url}${route}`, asSpace('nobody'))).status).toBe(404);
    }
  });

  it('turns a socket for no space away at the door, and lets one for a space in', async () => {
    await serveSpaces({ alice: await spaceWith('starter', 'alice-game') });
    const open = (space: string) =>
      new Promise<string>((resolve) => {
        const socket = new WebSocket(`${server!.url.replace('http', 'ws')}/ws`, {
          headers: { 'x-space': space },
        });
        socket.once('open', () => {
          socket.close();
          resolve('open');
        });
        socket.once('unexpected-response', (_request, response) =>
          resolve(String(response.statusCode)),
        );
        socket.once('error', () => resolve('error'));
      });
    expect(await open('nobody')).toBe('404');
    expect(await open('alice')).toBe('open');
  });

  it('asks for the space once for each request', async () => {
    const asked: string[] = [];
    await serveSpaces({ alice: await spaceWith('starter', 'alice-game') }, asked);
    await projectIds('alice');
    expect(asked).toEqual(['alice']);
  });

  it('is refused when nothing finds the spaces', async () => {
    await expect(startServer({ port: 0 })).rejects.toThrow('Give a project folder');
    await expect(startServer({ port: 0, extensions: [{ tokenRoutes: [] }] })).rejects.toThrow(
      'Give a project folder',
    );
  });
});
