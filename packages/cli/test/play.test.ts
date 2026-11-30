import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectLoadError, startServer } from '@trayful/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { parsePlayArgs } from '../src/options.js';
import { play } from '../src/play.js';
import { fakeCloudflared, scratchExamples, scratchProject } from './helpers.js';
import { TunnelError } from '../src/tunnel.js';

let appDir: string;

beforeAll(async () => {
  appDir = await mkdtemp(path.join(os.tmpdir(), 'trayful-app-'));
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Trayful</title>');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Plays with the given arguments until it is told to stop, then returns what it printed. */
async function playUntilStopped(args: string[]): Promise<string> {
  const lines: string[] = [];
  let url = '';
  const out = (s: string) => {
    lines.push(s);
    url ||= /on the table at (\S+)/.exec(s)?.[1] ?? '';
  };
  // While it serves, the table answers in the browser.
  const stopped = async () => expect((await fetch(url)).ok).toBe(true);
  expect(
    await play(parsePlayArgs([...args, '--port', '0', '--no-open']), out, {
      appDir,
      stopped,
      // Tunnel addresses here are made up; nothing answers at them.
      askPublic: () => Promise.resolve(undefined),
    }),
  ).toBe(0);
  return lines.join('\n');
}

describe('trayful play', () => {
  it('serves the table until it is stopped', async () => {
    const dir = await scratchProject();
    const out = await playUntilStopped([dir, '--table', 'first']);
    expect(out).toMatch(/^Harvest Moon is on the table at http:\/\/127\.0\.0\.1:\d+\n/);
    // Outside the current folder, the table's file is given in full.
    expect(out).toContain(`Saving to ${path.join(dir, 'tables', 'first.json')}.`);
    expect(out).toContain('Press Ctrl+C to stop.');
    expect(out).toContain('Saving and stopping…');
    expect(out).not.toContain('Invite');
  });

  it('says how to switch projects in a folder of projects', async () => {
    const examples = await scratchExamples();
    const out = await playUntilStopped([examples, '--project', 'harvest-moon', '--yes']);
    expect(out).toContain(`4 projects in ${examples}; switch between them in the browser.`);
  });

  it('asks before serving a busy folder for the first time, and only once', async () => {
    // The examples folder also holds the referee engine and an extension, which are no
    // projects. The repository marks it as a folder of projects; without that, Trayful asks.
    const examples = await scratchExamples();
    await rm(path.join(examples, '.trayful'), { recursive: true });
    const options = parsePlayArgs([examples, '--port', '0', '--no-open']);
    // The tests run without a terminal, so nobody can answer.
    await expect(play(options, vi.fn(), { appDir })).rejects.toThrow(
      /holds 2 other files and folders besides Trayful projects[\s\S]*add --yes/,
    );
    const no = vi.fn(() => Promise.resolve(false));
    await expect(play(options, vi.fn(), { appDir, confirm: no })).rejects.toThrow('Stopped');
    expect(existsSync(path.join(examples, '.trayful'))).toBe(false);

    const yes = vi.fn(() => Promise.resolve(true));
    const stopped = () => Promise.resolve();
    expect(await play(options, vi.fn(), { appDir, confirm: yes, stopped })).toBe(0);
    expect(yes).toHaveBeenCalledOnce();
    const again = vi.fn(() => Promise.resolve(true));
    expect(await play(options, vi.fn(), { appDir, confirm: again, stopped })).toBe(0);
    expect(again).not.toHaveBeenCalled();
  });

  it('prints invite links when sharing on the network', async () => {
    const out = await playUntilStopped([await scratchProject(), '--share']);
    expect(out).toContain('Invite others to table-1 with a link');
    expect(out).toMatch(/ {2}http:\/\/.+\/join\/\S+/);
  });

  it.skipIf(process.platform === 'win32')('adds a tunnel address to the invite links', async () => {
    vi.stubEnv(
      'TRAYFUL_CLOUDFLARED',
      await fakeCloudflared(`
        console.error('INF |  https://brave-little-moon.trycloudflare.com  |');
        setInterval(vi.fn(), 1000);
      `),
    );
    const out = await playUntilStopped([await scratchProject(), '--tunnel']);
    expect(out).toContain('Opening a tunnel…');
    expect(out).toContain('A quick tunnel gets a new address every start');
    expect(out).toMatch(/ {2}https:\/\/brave-little-moon\.trycloudflare\.com\/join\/\S+/);
  });

  it('stops when a public address reaches the table as if from this computer', async () => {
    const options = parsePlayArgs([
      await scratchProject(),
      '--port',
      '0',
      '--public-url',
      'https://play.example.com',
    ]);
    const askPublic = vi.fn(() => Promise.resolve({ ok: true, root: '/home/someone' }));
    await expect(play(options, vi.fn(), { appDir, askPublic })).rejects.toThrow(
      /everyone with a link would be the host/,
    );
    expect(askPublic).toHaveBeenCalledWith('https://play.example.com/api/health');
  });

  it('runs in owner mode with the secret from the environment', async () => {
    vi.stubEnv('TRAYFUL_OWNER_SECRET', 'x'.repeat(32));
    const out = await playUntilStopped([
      await scratchProject(),
      '--owner',
      '--public-url',
      'https://trayful.example.com',
    ]);
    expect(out).toContain(
      'Owner mode: sign in at https://trayful.example.com/sign-in, and connect agents to https://trayful.example.com/mcp.',
    );
    expect(out).toMatch(/ {2}https:\/\/trayful\.example\.com\/join\/\S+/);
  });

  it('needs a long enough owner secret for owner mode', async () => {
    const options = parsePlayArgs([await scratchProject(), '--port', '0', '--owner']);
    vi.stubEnv('TRAYFUL_OWNER_SECRET', '');
    await expect(play(options, vi.fn(), { appDir })).rejects.toThrow('TRAYFUL_OWNER_SECRET');
    vi.stubEnv('TRAYFUL_OWNER_SECRET', 'too short');
    await expect(play(options, vi.fn(), { appDir })).rejects.toThrow('at least 32 characters');
  });

  it('stops the server when the tunnel cannot open', async () => {
    vi.stubEnv('TRAYFUL_CLOUDFLARED', '/nonexistent/cloudflared');
    const options = parsePlayArgs([await scratchProject(), '--port', '0', '--tunnel']);
    await expect(play(options, vi.fn(), { appDir })).rejects.toThrow(TunnelError);
  });

  it('checks that the app is served, then exits, in a smoke test', async () => {
    vi.stubEnv('TRAYFUL_SMOKE_TEST', '1');
    const lines: string[] = [];
    const options = parsePlayArgs([await scratchProject(), '--port', '0']);
    expect(await play(options, (s) => lines.push(s), { appDir })).toBe(0);
    expect(lines.at(-1)).toBe('Smoke test passed.');
  });

  it('explains a port in use, a missing app and a broken project', async () => {
    const dir = await scratchProject();
    const running = await startServer({ projectDir: dir, port: 0, appDir, watch: false });
    try {
      const port = new URL(running.url).port;
      await expect(play(parsePlayArgs([dir, '--port', port]), vi.fn(), { appDir })).rejects.toThrow(
        `Port ${port} is in use. Is Trayful already running? Try --port <n>.`,
      );
    } finally {
      await running.close();
    }
    await expect(play(parsePlayArgs([dir]), vi.fn(), { appDir: '/nonexistent' })).rejects.toThrow(
      'The browser app has not been built yet.',
    );
    const notAProject = fileURLToPath(new URL('.', import.meta.url));
    await expect(
      play(parsePlayArgs([notAProject, '--port', '0']), vi.fn(), { appDir }),
    ).rejects.toThrow(ProjectLoadError);
  });

  it('waits for a repository when started on an empty data folder', async () => {
    const data = await mkdtemp(path.join(os.tmpdir(), 'trayful-data-'));
    const lines: string[] = [];
    const out = (s: string) => lines.push(s);
    const stopped = async () => {
      const url = /at (http\S+)/.exec(lines[0] ?? '')?.[1];
      expect(await (await fetch(`${url}/api/health`)).json()).toEqual({ ok: true, waiting: true });
    };
    const options = parsePlayArgs(['--data', data, '--port', '0', '--no-open']);
    expect(await play(options, out, { appDir, stopped })).toBe(0);
    expect(lines[0]).toMatch(/^Trayful is waiting for a repository at http/);
    expect(lines.join('\n')).toContain('connect_repository');
  });

  it('says why a repository could not be connected', async () => {
    const data = await mkdtemp(path.join(os.tmpdir(), 'trayful-data-'));
    const options = parsePlayArgs(['--data', data, '--repo', 'file:///etc', '--port', '0']);
    await expect(play(options, () => undefined, { appDir })).rejects.toThrow(/https:\/\//);
  });

  it('reads the git token from a file', async () => {
    const data = await mkdtemp(path.join(os.tmpdir(), 'trayful-data-'));
    const tokenFile = path.join(data, 'token');
    await writeFile(tokenFile, 'secret-token\n');
    vi.stubEnv('TRAYFUL_GIT_TOKEN_FILE', tokenFile);
    vi.stubEnv('TRAYFUL_GIT_NAME', 'Claes');
    const options = parsePlayArgs(['--data', data, '--port', '0', '--no-open']);
    expect(await play(options, () => undefined, { appDir, stopped: () => Promise.resolve() })).toBe(
      0,
    );
    // Git asks a script for the token; the token itself is never written down.
    const askpass = await readFile(path.join(data, '.trayful', 'git-askpass.sh'), 'utf8');
    expect(askpass).toContain('TRAYFUL_GIT_TOKEN');
    expect(askpass).not.toContain('secret-token');
  });

  it('keeps one data folder to one repository', async () => {
    const data = await mkdtemp(path.join(os.tmpdir(), 'trayful-data-'));
    await mkdir(path.join(data, '.trayful'));
    await writeFile(
      path.join(data, '.trayful', 'repository.json'),
      JSON.stringify({ url: 'https://github.com/me/first', branch: 'main', path: '' }),
    );
    const options = parsePlayArgs(['--data', data, '--repo', 'https://github.com/me/second']);
    await expect(play(options, () => undefined, { appDir })).rejects.toThrow(
      /already connected to https:\/\/github\.com\/me\/first/,
    );
  });

  it('commits as the email address given, with an empty token taken as none', async () => {
    const data = await mkdtemp(path.join(os.tmpdir(), 'trayful-data-'));
    vi.stubEnv('TRAYFUL_GIT_TOKEN', '');
    vi.stubEnv('TRAYFUL_GIT_EMAIL', 'me@example.com');
    const options = parsePlayArgs(['--data', data, '--port', '0', '--no-open']);
    expect(await play(options, () => undefined, { appDir, stopped: () => Promise.resolve() })).toBe(
      0,
    );
    expect(existsSync(path.join(data, '.trayful', 'git-askpass.sh'))).toBe(false);
  });
});
