import { cp, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSheet, pullSheet } from '../../src/projects/sheets.js';
import { readTray, saveTray } from '../../src/projects/tray.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const LINK = 'https://docs.google.com/spreadsheets/d/abc123/edit#gid=5';
const EXPORT = 'https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=5';
const FILE = 'https://doc-0s-sheets.googleusercontent.com/export/abc?gid=5';
const ROWS = 'title,text,value,count\r\nRaid,Take a card.,4,3\r\n';

let workspace: Workspace | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  await workspace?.close();
  workspace = undefined;
});

/** Answers each URL as Google would: the export link redirects to the file. */
function google(answers: Record<string, () => Response>) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: URL, init: RequestInit) => {
    expect(init.redirect).toBe('manual');
    asked.push(url.href);
    const answer = answers[url.href];
    return Promise.resolve(answer ? answer() : new Response('', { status: 404 }));
  });
  return asked;
}

const redirect = (to: string) => () =>
  new Response(null, { status: 307, headers: { location: to } });
const csv = (body: string) => () =>
  new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8' } });

async function linked(): Promise<{ ws: Workspace; dir: string; id: string }> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-sheet-')), 'game');
  await cp(examplePath('starter'), dir, { recursive: true });
  workspace = await Workspace.open(dir, { watch: false });
  const id = workspace.active.projectId;
  const { tables } = await readTray(workspace, id, 'card');
  await saveTray(workspace, id, 'card', {
    entries: [{ deck: 'cards', from: 'data/cards.csv', sheet: LINK }],
    tables,
  });
  return { ws: workspace, dir, id };
}

describe('pulling a sheet', () => {
  it("replaces the CSV file's rows with the sheet's, written as the Tray writes CSV", async () => {
    const { ws, dir, id } = await linked();
    const asked = google({ [EXPORT]: redirect(FILE), [FILE]: csv(ROWS) });
    const tray = await pullSheet(ws, id, 'card', 0);
    expect(asked).toEqual([EXPORT, FILE]);
    expect(await readFile(path.join(dir, 'data/cards.csv'), 'utf8')).toBe(
      'title,text,value,count\nRaid,Take a card.,4,3\n',
    );
    expect(tray.tables['data/cards.csv']!.rows).toEqual([['Raid', 'Take a card.', '4', '3']]);
    expect(ws.project(id).components.filter((c) => c.type === 'card')).toHaveLength(3);
  });

  it('keeps the file when the sheet would break the project', async () => {
    const { ws, dir, id } = await linked();
    const before = await readFile(path.join(dir, 'data/cards.csv'), 'utf8');
    google({ [EXPORT]: csv('title,value\nRaid,lots\n') });
    await expect(pullSheet(ws, id, 'card', 0)).rejects.toThrow(/would break the project/);
    expect(await readFile(path.join(dir, 'data/cards.csv'), 'utf8')).toBe(before);
  });

  it('refuses an entry that names no sheet', async () => {
    const { ws, id } = await linked();
    await expect(pullSheet(ws, id, 'token', 0)).rejects.toThrow(/names a sheet/);
  });
});

describe('fetching a sheet', () => {
  it('says how to share a sheet that asks to sign in', async () => {
    google({ [EXPORT]: redirect('https://accounts.google.com/ServiceLogin?continue=x') });
    await expect(fetchSheet(LINK)).rejects.toThrow(/Anyone with the link/);
    google({
      [EXPORT]: () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    });
    await expect(fetchSheet(LINK)).rejects.toThrow(/Anyone with the link/);
    google({ [EXPORT]: () => new Response('', { status: 401 }) });
    await expect(fetchSheet(LINK)).rejects.toThrow(/Anyone with the link/);
  });

  it('follows redirects only to Google over https', async () => {
    const asked = google({ [EXPORT]: redirect('file://doc.googleusercontent.com/x') });
    await expect(fetchSheet(LINK)).rejects.toThrow(/Anyone with the link/);
    expect(asked).toEqual([EXPORT]);
  });

  it('refuses links that are not to Google Sheets, before asking anything', async () => {
    const asked = google({});
    await expect(fetchSheet('https://example.com/a.csv')).rejects.toThrow(/not a Google Sheets/);
    expect(asked).toEqual([]);
  });

  it('reports a missing sheet, a failing Google, a large sheet and endless redirects', async () => {
    google({});
    await expect(fetchSheet(LINK)).rejects.toThrow(/no such sheet/);
    google({ [EXPORT]: () => new Response('', { status: 503 }) });
    await expect(fetchSheet(LINK)).rejects.toThrow(/answered 503/);
    google({
      [EXPORT]: () =>
        new Response('a', {
          headers: { 'content-type': 'text/csv', 'content-length': String(9 * 1024 * 1024) },
        }),
    });
    await expect(fetchSheet(LINK)).rejects.toThrow(/larger than 8 MB/);
    google({ [EXPORT]: csv('a\n'.repeat(4.5 * 1024 * 1024)) });
    await expect(fetchSheet(LINK)).rejects.toThrow(/larger than 8 MB/);
    google({ [EXPORT]: redirect(EXPORT) });
    await expect(fetchSheet(LINK)).rejects.toThrow(/too many times/);
  });

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('getaddrinfo ENOTFOUND')));
    await expect(fetchSheet(LINK)).rejects.toThrow(/Could not reach Google Sheets \(getaddrinfo/);
  });
});
