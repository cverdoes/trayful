import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { git, writeAskpass } from '../../src/git/git.js';

/** The passwords git sent to each server, by its port. */
const sent = new Map<string, string[]>();

/** A server that turns everyone away, as GitHub does without the right token. */
let server: Server;
let url: string;
/** A server that sends git on to `server`, as a repository that moved does. */
let redirecting: Server;
let redirectingUrl: string;

/** Starts a server on a port of its own, and gives its address. */
async function listen(answer: Server): Promise<string> {
  await new Promise<void>((resolve) => answer.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(answer.address() as AddressInfo).port}/me/game.git`;
}

beforeAll(async () => {
  process.env.NO_PROXY = '127.0.0.1';
  process.env.no_proxy = '127.0.0.1';
  server = createServer((request, response) => {
    const port = request.headers.host!.split(':')[1]!;
    const auth = request.headers.authorization;
    if (auth)
      sent.set(port, [...(sent.get(port) ?? []), Buffer.from(auth.slice(6), 'base64').toString()]);
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="git"' }).end();
  });
  url = await listen(server);
  redirecting = createServer((request, response) => {
    response.writeHead(302, { location: new URL(request.url!, url).href }).end();
  });
  redirectingUrl = await listen(redirecting);
});

afterAll(() => {
  server.close();
  redirecting.close();
});

describe('git', () => {
  it('says a private repository needs a token', async () => {
    await expect(git(['ls-remote', url], { cwd: os.tmpdir() })).rejects.toThrow(
      /needs a token: start Trayful with TRAYFUL_GIT_TOKEN/,
    );
  });

  it('says when the token was refused, without repeating it', async () => {
    const run = git(['ls-remote', url], { cwd: os.tmpdir(), token: 'secret-token' });
    await expect(run).rejects.toThrow(/refused the token in TRAYFUL_GIT_TOKEN/);
    await expect(run).rejects.not.toThrow(/secret-token/);
  });

  it("gives the token only to the repository's own server", async () => {
    const askpass = await writeAskpass(await mkdtemp(path.join(os.tmpdir(), 'trayful-askpass-')));
    const options = { cwd: os.tmpdir(), token: 'secret-token', askpass };
    await expect(git(['ls-remote', url], { ...options, remote: url })).rejects.toThrow();
    const port = new URL(url).port;
    expect(sent.get(port)).toEqual(['x-access-token:secret-token']);

    // A repository that sends git elsewhere does not get the token sent there.
    sent.clear();
    const moved = git(['ls-remote', redirectingUrl], { ...options, remote: redirectingUrl });
    await expect(moved).rejects.toThrow();
    expect(sent.get(port)).toBeUndefined();
  });
});
