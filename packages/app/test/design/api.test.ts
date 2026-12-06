import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteSetup,
  fetchFileText,
  fetchProjectFiles,
  renameSetup,
  saveFileText,
  saveTray,
  setDefaultSetup,
  setupsInTheWay,
} from '../../src/design/api';
import { RouteError } from '../../src/http';

interface Call {
  url: string;
  method: string;
  body: unknown;
}

/** A stand-in for the server: records each call and answers `body` with `status`. */
function answers(body: unknown, status = 200) {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('the project files', () => {
  it('lists them, and reads one by its path', async () => {
    const calls = answers([{ file: 'trayful.yaml', kind: 'manifest' }]);
    expect(await fetchProjectFiles('my game')).toEqual([
      { file: 'trayful.yaml', kind: 'manifest' },
    ]);
    await fetchFileText('my game', 'setups/start.yaml');
    expect(calls.map((c) => c.url)).toEqual([
      '/api/project-files?project=my%20game',
      '/api/project-files/text?project=my%20game&file=setups%2Fstart.yaml',
    ]);
  });

  it('saves one, with the version it was read at', async () => {
    const calls = answers({ text: 'a: 1\n', baseHash: 'v2' });
    expect(await saveFileText('g', 'trayful.yaml', { text: 'a: 1\n', baseHash: 'v1' })).toEqual({
      ok: true,
      baseHash: 'v2',
    });
    expect(calls[0]).toMatchObject({ method: 'PUT', body: { text: 'a: 1\n', baseHash: 'v1' } });
  });

  it('tells a file changed meanwhile from a change that breaks the project', async () => {
    answers({ error: 'trayful.yaml changed' }, 409);
    expect(await saveFileText('g', 'trayful.yaml', { text: '' })).toEqual({
      ok: false,
      conflict: true,
      message: 'trayful.yaml changed',
    });
    answers({ error: 'That change would break the project' }, 400);
    expect(await saveFileText('g', 'trayful.yaml', { text: '' })).toMatchObject({
      ok: false,
      conflict: false,
    });
  });
});

describe('the setups', () => {
  it('renames, deletes and picks the default one', async () => {
    const calls = answers({});
    await renameSetup('g', 'two players', 'Head to head');
    await deleteSetup('g', 'start');
    await setDefaultSetup('g', null);
    expect(calls).toEqual([
      {
        url: '/api/setups/two%20players/rename?project=g',
        method: 'POST',
        body: { to: 'Head to head' },
      },
      { url: '/api/setups/start?project=g', method: 'DELETE', body: undefined },
      { url: '/api/default-setup?project=g', method: 'PUT', body: { setup: null } },
    ]);
  });

  it('names the setups that refused a Tray change, and saves it again taking it out of them', async () => {
    const setups = [{ id: 'start', name: 'Start' }];
    answers({ error: 'The setup "Start" uses what that change takes away', setups }, 400);
    const tray = { entries: [], tables: {} };
    const refused = await saveTray('g', 'card', tray).catch((err: unknown) => err);
    expect(refused).toBeInstanceOf(RouteError);
    expect(setupsInTheWay(refused)).toEqual(setups);
    expect(setupsInTheWay(new Error('other'))).toBeUndefined();

    const calls = answers(tray);
    await saveTray('g', 'card', tray, true);
    expect(calls[0]?.body).toEqual({ ...tray, fromSetups: true });
  });
});
