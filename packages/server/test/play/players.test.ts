import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FilePlayerStore,
  MemoryPlayerStore,
  Players,
  type PlayersData,
} from '../../src/play/players.js';

describe('Players', () => {
  it('admits an engine to one table, maybe seeing everything, until it is sent away', async () => {
    const players = await Players.open(new MemoryPlayerStore());
    const { player, secret } = await players.admitEngine('Referee', 'game/table-1', true);
    expect(player).toMatchObject({ id: 'referee', kind: 'agent', role: 'engine' });
    expect(players.tablesOf('referee')).toEqual(['game/table-1']);
    expect(players.seesEverything('referee', 'game/table-1')).toBe(true);
    expect(players.seesEverything('referee', 'game/other')).toBe(false);
    const plain = await players.admitEngine('Referee', 'game/table-1', false);
    expect(players.seesEverything(plain.player.id, 'game/table-1')).toBe(false);

    await players.dismiss('referee');
    expect(players.authenticate('referee', secret)).toBeUndefined();
    const { id } = await players.agent('Claude');
    await expect(players.dismiss(id)).rejects.toThrow('No engine "claude"');
  });

  it('knows an agent by the name it joins with, and assumes none', async () => {
    const players = await Players.open(new MemoryPlayerStore());
    expect(players.list()).toEqual([]);
    await players.join('Ada', 'guest');
    const ada = await players.agent(' Ada ');
    const gpt = await players.agent('GPT');
    expect(ada).toMatchObject({ id: 'ada-2', name: 'Ada', kind: 'agent', role: 'agent' });
    expect(gpt).toMatchObject({ id: 'gpt', kind: 'agent' });
    expect(ada.color).not.toBe(gpt.color);
    expect(await players.agent('ada')).toEqual(ada);
    expect(players.authenticate(ada.id, '')).toBeUndefined();
    await expect(players.agent('  ')).rejects.toThrow(/name/);
  });

  it('gives each player a unique id and a secret only they know', async () => {
    const players = await Players.open(new MemoryPlayerStore());
    await players.agent('Claude');
    const a = await players.join('  Åsa   Öberg ', 'guest');
    const b = await players.join('Åsa Öberg', 'guest');
    const c = await players.join('Claude', 'guest');
    expect([a.player.id, b.player.id, c.player.id]).toEqual([
      'asa-oberg',
      'asa-oberg-2',
      'claude-2',
    ]);
    expect(a.player.name).toBe('Åsa Öberg');
    expect(players.authenticate('asa-oberg', a.secret)).toEqual(a.player);
    expect(players.authenticate('asa-oberg', b.secret)).toBeUndefined();
    await expect(players.join('   ', 'guest')).rejects.toThrow(/name/);
  });

  it('names the host as it is told', async () => {
    const players = await Players.open(new MemoryPlayerStore(), 'claes');
    expect((await players.host()).name).toBe('Claes');
  });

  it('makes one host, and keeps players and the invite between runs', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'trayful-players-'));
    const store = FilePlayerStore.in(root);
    const first = await Players.open(store);
    const [h1, h2] = await Promise.all([first.host(), first.host()]);
    expect(h1).toEqual(h2);
    const { secret } = await first.join('Bob', 'guest');

    const again = await Players.open(store);
    expect(again.invite).toBe(first.invite);
    expect(again.authenticate('bob', secret)?.name).toBe('Bob');
    expect((await again.host()).id).toBe(h1.id);
    expect(await readFile(store.file, 'utf8')).not.toContain(secret);
    if (process.platform !== 'win32') expect((await stat(store.file)).mode & 0o077).toBe(0);
  });

  it('opens a file written before invites were per table', async () => {
    const store = new MemoryPlayerStore();
    const old = { players: [], invite: 'old-token' } as unknown as PlayersData;
    await store.save(old);
    const players = await Players.open(store);
    expect(players.byToken('old-token')).toBeUndefined();
    const invite = await players.invite('harvest-moon', 'table-1');
    expect(players.byToken(invite.token)).toStrictEqual(invite);
    expect(await store.load()).not.toHaveProperty('invite');
  });

  it('keeps a guest signed in on their last five browsers', async () => {
    const players = await Players.open(new MemoryPlayerStore());
    const { secret: first } = await players.join('Anna', 'guest');
    const later = [];
    for (let i = 0; i < 4; i++) later.push(await players.welcomeBack('anna'));
    expect(players.authenticate('anna', first)?.id).toBe('anna');
    const newest = await players.welcomeBack('anna');
    expect(players.authenticate('anna', first)).toBeUndefined();
    expect([...later, newest].every((s) => players.authenticate('anna', s))).toBe(true);
    const { id } = await players.agent('Claude');
    await expect(players.welcomeBack(id)).rejects.toThrow('No guest "claude"');
  });

  it("moves a renamed table's invite, guests, engines and return links to its new name", async () => {
    const players = await Players.open(new MemoryPlayerStore());
    await players.host();
    await players.join('Anna', 'guest');
    const invite = await players.invite('game', 'table-1');
    const old = await players.invite('game', 'later');
    await players.grant('anna', ['game/table-1', 'game/later', 'other/table-1']);
    await players.admitEngine('Referee', 'game/table-1', true);
    const comeBack = await players.returnToken('anna', 'game', 'table-1');

    await players.renameTable('game', 'table-1', 'later');
    expect(players.byToken(invite.token)).toEqual({ ...invite, table: 'later' });
    // The invite the new name had before, from a table deleted since, no longer lets anyone in.
    expect(players.byToken(old.token)).toBeUndefined();
    expect(players.tablesOf('anna')).toEqual(['game/later', 'other/table-1']);
    expect(players.seesEverything('referee', 'game/later')).toBe(true);
    expect(players.seesEverything('referee', 'game/table-1')).toBe(false);
    expect(await players.useReturnToken(comeBack)).toMatchObject({
      project: 'game',
      table: 'later',
    });
  });

  it('lists the guests invited to a table', async () => {
    const players = await Players.open(new MemoryPlayerStore());
    await players.host();
    await players.join('Anna', 'guest');
    await players.join('Bo', 'guest');
    await players.grant('anna', ['game/table-1']);
    await players.grant('bo', ['game/table-2']);
    expect(players.guestsOf(new Set(['game/table-1'])).map((p) => p.id)).toEqual(['anna']);
  });

  it('opens a file written when each player had one secret', async () => {
    const store = new MemoryPlayerStore();
    const fresh = await Players.open(store);
    const { secret } = await fresh.join('Bob', 'guest');
    const data = (await store.load())!;
    const bob = data.players.find((p) => p.id === 'bob')!;
    const { secretHashes, ...rest } = bob;
    const old = { ...data, players: [{ ...rest, secretHash: secretHashes[0] }] };
    await store.save(old as unknown as PlayersData);
    const players = await Players.open(store);
    expect(players.authenticate('bob', secret)?.name).toBe('Bob');
    expect(JSON.stringify(await store.load())).not.toContain('"secretHash"');
  });
});
