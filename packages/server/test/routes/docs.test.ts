import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../../src/server.js';
import { examplePath } from '../paths.js';

let server: RunningServer;

beforeAll(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-docs-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  server = await startServer({ projectDir: dir, port: 0, appDir: path.join(dir, 'no-app') });
});

afterAll(() => server.close());

const get = (route: string, headers: Record<string, string> = {}) =>
  fetch(`${server.url}${route}`, { headers });

describe('the documentation in the browser', () => {
  it('serves a shipped page as Markdown', async () => {
    const page = await get('/api/docs/howto/design-components.md');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toContain('text/markdown');
    expect(await page.text()).toMatch(/^# Design components in the browser/);
  });

  it('serves nothing outside the docs folder, and nothing but Markdown', async () => {
    for (const route of [
      '/api/docs/nope.md',
      '/api/docs/..%2Fpackage.json',
      '/api/docs/..%2F..%2Ftrayful.yaml',
      '/api/docs/%2Fetc%2Fpasswd',
      '/api/docs/',
    ]) {
      expect((await get(route)).status, route).toBe(404);
    }
  });

  it('is for people at the table, not for anyone on the network', async () => {
    const stranger = await get('/api/docs/guide/playing.md', { 'x-forwarded-for': '203.0.113.9' });
    expect(stranger.status).toBe(403);
  });
});
