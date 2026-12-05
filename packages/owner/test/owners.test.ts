import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '@trayful/server/public';
import { OwnerError, ownerMode } from '../src/index.js';

const SECRETS: Record<string, string> = {
  alice: 'alice-secret-'.padEnd(40, 'a'),
  bob: 'bob-secret-'.padEnd(40, 'b'),
};
/** Requests through the proxy in front of a hosted Trayful: from elsewhere, so not the host. */
const REMOTE = { 'x-forwarded-for': '203.0.113.9' };

let server: RunningServer;

beforeEach(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-owners-')), 'game');
  await cp(fileURLToPath(new URL('../../../examples/harvest-moon', import.meta.url)), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  const appDir = path.join(dir, '..', 'app');
  await mkdir(appDir);
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Trayful</title>');
  // The space a request is for is named in a header here; a real server reads its address.
  const spaceOf = (request: { headers: Record<string, string | string[] | undefined> }) =>
    SECRETS[String(request.headers['x-space'])];
  server = await startServer({
    projectDir: dir,
    port: 0,
    appDir,
    extensions: [ownerMode(spaceOf)],
  });
});

afterEach(async () => {
  await server.close();
});

function request(
  space: string,
  route: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {},
) {
  return fetch(`${server.url}${route}`, {
    redirect: 'manual',
    ...init,
    headers: { ...REMOTE, origin: server.url, 'x-space': space, ...init.headers },
  });
}

function signInAs(space: string, secret: string | undefined) {
  return request(space, '/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: secret ?? '', next: '/' }).toString(),
  });
}

async function isHost(reply: Response): Promise<boolean> {
  return ((await reply.json()) as { host: boolean }).host;
}

describe('owner mode with an owner for each space', () => {
  it('signs each owner in to their own space only', async () => {
    const reply = await signInAs('alice', SECRETS.alice);
    expect(reply.status).toBe(303);
    const cookie = reply.headers.get('set-cookie')!.split(';')[0]!;

    expect(await isHost(await request('alice', '/api/me', { headers: { cookie } }))).toBe(true);
    // The same cookie, at another space, is no sign-in.
    expect(await isHost(await request('bob', '/api/me', { headers: { cookie } }))).toBe(false);
    // And one owner's secret does not open another's space.
    expect((await signInAs('bob', SECRETS.alice)).status).toBe(401);
  });

  it('takes a space owner secret as a bearer token in that space only', async () => {
    const bearer = { authorization: `Bearer ${SECRETS.alice}` };
    expect(await isHost(await request('alice', '/api/me', { headers: bearer }))).toBe(true);
    // Another space does not take it, so the request is refused.
    expect((await request('bob', '/api/me', { headers: bearer })).status).toBe(403);
  });

  it('registers an agent in one space and does not know it in another', async () => {
    const registered = await request('alice', '/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude', redirect_uris: ['https://claude.example/cb'] }),
    });
    expect(registered.status).toBe(201);
    const { client_id: clientId } = (await registered.json()) as { client_id: string };

    const authorize = (space: string) =>
      request(
        space,
        `/oauth/authorize?${new URLSearchParams({
          client_id: clientId,
          redirect_uri: 'https://claude.example/cb',
          response_type: 'code',
          code_challenge: 'x',
          code_challenge_method: 'S256',
        }).toString()}`,
      );
    expect((await authorize('alice')).status).toBe(200);
    expect((await authorize('bob')).status).toBe(400);
  });

  it('gives a request for no space no sign-in and no OAuth', async () => {
    for (const route of [
      '/sign-in',
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-authorization-server',
      '/oauth/authorize',
    ]) {
      expect((await request('nobody', route)).status).toBe(404);
    }
    for (const route of ['/oauth/register', '/oauth/token']) {
      expect((await request('nobody', route, { method: 'POST' })).status).toBe(404);
    }
    expect((await signInAs('nobody', SECRETS.alice)).status).toBe(404);
    expect(await isHost(await request('nobody', '/api/me'))).toBe(false);
    // Nothing to sign in to, so the table's page is not sent there either.
    expect((await request('nobody', '/')).headers.get('location')).not.toBe('/sign-in');
  });
});

describe('ownerMode', () => {
  it('stops at start for a single secret that is too short', () => {
    expect(() => ownerMode('short')).toThrow(OwnerError);
  });
});
