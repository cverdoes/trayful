import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Piece } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../../src/server.js';
import { examplePath } from '../paths.js';
import { openSocket } from '../sockets.js';

/** Requests through a tunnel: from elsewhere, so not the host. */
const REMOTE = { 'x-forwarded-for': '203.0.113.9' };
const DECK = 'deck:actions';

let server: RunningServer;
let host: string;

beforeEach(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-returning-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  server = await startServer({ projectDir: dir, port: 0, seed: 7, appDir: path.join(dir, 'x') });
  host = (await server.workspace.players.host()).id;
});

afterEach(async () => {
  await server.close();
});

/** Follows the table's invite link on a browser with no cookies yet; returns its invite cookie. */
async function followInvite(): Promise<string> {
  const { token } = await server.workspace.players.invite(server.session.projectId, 'table-1');
  const invite = await fetch(`${server.url}/join/${token}`, {
    headers: REMOTE,
    redirect: 'manual',
  });
  return invite.headers.get('set-cookie')!.split(';')[0]!;
}

/** Joins as a new guest and returns the browser's cookies. */
async function joinAs(name: string): Promise<string> {
  const inviteCookie = await followInvite();
  const join = await post('/api/join', { name }, inviteCookie);
  return `${inviteCookie}; ${join.headers.get('set-cookie')!.split(';')[0]}`;
}

function post(url: string, body: unknown, cookie?: string) {
  return fetch(`${server.url}${url}`, {
    method: 'POST',
    headers: { ...REMOTE, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

async function me(cookie: string) {
  const reply = await fetch(`${server.url}/api/me`, { headers: { ...REMOTE, cookie } });
  return (await reply.json()) as { player?: { id: string }; returning: { id: string }[] };
}

/** The host at the table, with a card dealt into Anna's hand. */
async function hostDealingToAnna() {
  const table = await openSocket(server.url);
  await table.nextOf('state');
  table.send({ type: 'command', command: { type: 'deal', from: DECK, to: ['hand:anna'] } });
  await table.nextOf('state');
  return table;
}

/** Anna, on a new browser, asks to come back; the host at `table` answers. */
async function comeBack(table: Awaited<ReturnType<typeof openSocket>>, answer: string) {
  const inviteCookie = await followInvite();
  expect((await me(inviteCookie)).returning.map((p) => p.id)).toEqual(['anna']);
  const asking = post('/api/rejoin', { player: 'anna' }, inviteCookie);
  const { prompts } = await table.nextOf('prompts');
  expect(prompts[0]).toMatchObject({ title: 'Someone is back', from: 'Trayful' });
  table.send({ type: 'answer', prompt: prompts[0]!.id, answer: [answer] });
  const reply = await asking;
  const playerCookie = reply.headers.get('set-cookie')?.split(';')[0];
  return { status: reply.status, cookie: `${inviteCookie}; ${playerCookie}` };
}

describe('guests coming back', () => {
  it('gets a guest the host recognises their own player, seat and hand back', async () => {
    const before = await joinAs('Anna');
    const table = await hostDealingToAnna();

    const { status, cookie } = await comeBack(table, 'allow');
    expect(status).toBe(200);
    expect((await me(cookie)).player?.id).toBe('anna');
    // The browser Anna used before is still signed in too.
    expect((await me(before)).player?.id).toBe('anna');

    const anna = await openSocket(server.url, undefined, { ...REMOTE, cookie });
    const { state } = await anna.nextOf('state');
    const hand = Object.values(state.objects).filter(
      (o) => o.kind === 'piece' && o.hand === 'anna',
    );
    expect(hand).toHaveLength(1);
    expect((hand[0] as Piece).id).not.toMatch(/^hidden-/);
    table.socket.close();
    anna.socket.close();
  });

  it('turns away someone the host does not recognise', async () => {
    await joinAs('Anna');
    const table = await hostDealingToAnna();
    const { status, cookie } = await comeBack(table, 'deny');
    expect(status).toBe(403);
    expect((await me(cookie)).player).toBeUndefined();
    table.socket.close();
  });

  it('offers only guests of the invited table who are away', async () => {
    const anna = await joinAs('Anna');
    const bo = await joinAs('Bo');
    const playing = await openSocket(server.url, undefined, { ...REMOTE, cookie: bo });
    await playing.nextOf('state');
    expect((await me(anna)).returning.map((p) => p.id)).toEqual([]);
    const fresh = await followInvite();
    expect((await me(fresh)).returning.map((p) => p.id)).toEqual(['anna']);
    const asBo = await post('/api/rejoin', { player: 'bo' }, fresh);
    expect(asBo.status).toBe(400);
    const asHost = await post('/api/rejoin', { player: host }, fresh);
    expect(asHost.status).toBe(400);
    const uninvited = await post('/api/rejoin', { player: 'anna' });
    expect(uninvited.status).toBe(403);
    // Spelled another way, the route is still the same route to the guards.
    const spelled = await post('/api/rejoi%6E', { player: 'anna' });
    expect(spelled.status).toBe(403);
    // A guest of one table cannot be claimed through an invite to another.
    await server.workspace.duplicateTable(server.session.projectId, 'table-1', 'table-2');
    const other = await server.workspace.players.invite(server.session.projectId, 'table-2');
    const elsewhere = await fetch(`${server.url}/join/${other.token}`, {
      headers: REMOTE,
      redirect: 'manual',
    });
    const otherCookie = elsewhere.headers.get('set-cookie')!.split(';')[0]!;
    const fromTable2 = await post('/api/rejoin', { player: 'anna', table: 'table-2' }, otherCookie);
    expect(fromTable2.status).toBe(400);
    playing.socket.close();
  });

  it('signs a guest back in once with a return link the host made', async () => {
    await joinAs('Anna');
    server.addShareBase('https://table.example');
    const remote = await post('/api/players/anna/return-link', {});
    expect(remote.status).toBe(403);
    const made = await server.app.inject({
      method: 'POST',
      url: '/api/players/anna/return-link',
      payload: {},
    });
    const { links } = made.json<{ links: string[] }>();
    expect(links[0]).toMatch(/^https:\/\/table\.example\/back\/anna\./);
    const back = new URL(links[0]!).pathname;

    const used = await fetch(`${server.url}${back}`, { headers: REMOTE, redirect: 'manual' });
    expect(used.headers.get('location')).toBe(
      `/?project=${server.session.projectId}&table=table-1`,
    );
    const cookie = used.headers.get('set-cookie')!.split(';')[0]!;
    expect((await me(cookie)).player?.id).toBe('anna');

    const again = await fetch(`${server.url}${back}`, { headers: REMOTE, redirect: 'manual' });
    expect(again.headers.get('location')).toBe('/?invite=expired');
  });

  it('lets the host put the hand of a guest who left on the table, face down', async () => {
    await joinAs('Anna');
    const table = await hostDealingToAnna();
    const remote = await post('/api/players/anna/empty-hand', {});
    expect(remote.status).toBe(403);
    const emptied = await server.app.inject({
      method: 'POST',
      url: '/api/players/anna/empty-hand',
      payload: {},
    });
    expect(emptied.statusCode).toBe(200);
    const pieces = Object.values(server.session.engine.state.objects);
    expect(pieces.some((o) => o.kind === 'piece' && o.hand === 'anna')).toBe(false);
    const { state, activity } = await table.nextOf('state');
    expect(activity).toMatchObject({ player: host, text: "put Anna's hand on the table" });
    expect(state.hands).toEqual({});

    const nothing = await server.app.inject({
      method: 'POST',
      url: '/api/players/anna/empty-hand',
      payload: {},
    });
    expect(nothing.json()).toMatchObject({ error: 'Anna holds nothing.' });
    table.socket.close();
  });
});
