import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ServerMessage, Stack } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TableSession } from '../../src/play/session.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const DECK = 'deck:actions';
let workspace: Workspace;
let table: TableSession;
let anna: string;
let bo: string;
/** What each player heard, by player id. */
let heard: Record<string, ServerMessage[]>;

beforeEach(async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-look-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  workspace = await Workspace.open(dir, { seed: 1, watch: false, saveDelayMs: 0 });
  table = workspace.active;
  anna = (await workspace.players.join('Anna', 'guest')).player.id;
  bo = (await workspace.players.join('Bo', 'guest')).player.id;
  heard = { [anna]: [], [bo]: [] };
  for (const id of [anna, bo]) table.subscribe((m) => heard[id]!.push(m), id);
});
afterEach(() => workspace.close());

/** The last look a player was sent: the cards' ids, or undefined once it ended. */
function lastLook(player: string) {
  const looks = heard[player]!.filter((m) => m.type === 'looking');
  return looks.at(-1)?.look;
}

function lastLookers(player: string) {
  const all = heard[player]!.filter((m) => m.type === 'lookers');
  return all.at(-1)?.lookers;
}

const deckItems = () => (table.engine.state.objects[DECK] as Stack).items;

describe('looking through a pile', () => {
  it('shows the looker the faces of the top cards, and only tells the others who looks', () => {
    const top = deckItems().slice(-2);
    const boStateBefore = JSON.stringify(table.stateMessage(bo));
    expect(table.handle({ type: 'look', id: DECK, top: 2 }, anna)).toBeUndefined();
    const look = lastLook(anna)!;
    expect(look).toMatchObject({ pile: DECK, top: 2 });
    expect(look.cards.map((c) => c.data)).toEqual(
      top.map((id) => (table.engine.state.objects[id] as { data?: unknown }).data),
    );
    expect(look.cards.every((c) => c.id.startsWith('hidden-'))).toBe(true);
    expect(lastLook(bo)).toBeUndefined();
    expect(heard[bo]!.some((m) => m.type === 'looking')).toBe(false);
    expect(lastLookers(bo)).toEqual([{ player: anna, pile: DECK, top: 2 }]);
    expect(JSON.stringify(table.stateMessage(bo))).toBe(boStateBefore);
  });

  it('follows the cards as they are taken, and ends when none are left', () => {
    table.handle({ type: 'look', id: DECK, top: 2 }, anna);
    const [first, second] = lastLook(anna)!.cards;
    table.handle(
      { type: 'command', command: { type: 'take', id: first!.id, to: `hand:${anna}` } },
      anna,
    );
    expect(lastLook(anna)!.cards.map((c) => c.data)).toEqual([second!.data]);
    table.handle(
      { type: 'command', command: { type: 'take', id: second!.id, to: `hand:${anna}` } },
      anna,
    );
    expect(lastLook(anna)).toBeUndefined();
    expect(lastLookers(bo)).toEqual([]);
  });

  it('lets the looker put the pile in a new order and keep looking', () => {
    table.handle({ type: 'look', id: DECK, top: 2 }, anna);
    const items = [...deckItems()];
    const reordered = [...items.slice(0, -2), items.at(-1)!, items.at(-2)!];
    table.handle({ type: 'command', command: { type: 'order', id: DECK, items: reordered } }, anna);
    expect(deckItems()).toEqual(reordered);
    expect(lastLook(anna)!.cards).toHaveLength(2);
  });

  it('ends when the pile is shuffled, the player is done, or they leave', () => {
    table.handle({ type: 'look', id: DECK }, anna);
    expect(lastLook(anna)!.cards).toHaveLength(deckItems().length);
    table.handle({ type: 'command', command: { type: 'shuffle', id: DECK } }, bo);
    expect(lastLook(anna)).toBeUndefined();

    table.handle({ type: 'look', id: DECK }, anna);
    table.handle({ type: 'stop-looking' }, anna);
    expect(lastLook(anna)).toBeUndefined();

    const leave = table.subscribe(() => undefined, 'cy');
    table.handle({ type: 'look', id: DECK }, 'cy');
    expect(lastLookers(anna)).toEqual([{ player: 'cy', pile: DECK }]);
    leave();
    expect(lastLookers(anna)).toEqual([]);
  });

  it('refuses spectators, things that are not piles, and counts that are not whole', () => {
    const error = (message: Parameters<TableSession['handle']>[0], player?: string) =>
      table.handle(message, player);
    expect(error({ type: 'look', id: DECK })).toMatchObject({ type: 'error' });
    expect(error({ type: 'look', id: 'coins' }, anna)).toMatchObject({
      message: expect.stringContaining('Name the pile') as unknown,
    });
    for (const top of [0, 1.5, -1, '2'])
      expect(error({ type: 'look', id: DECK, top: top as number }, anna)).toMatchObject({
        message: expect.stringContaining('`top`') as unknown,
      });
    expect(lastLookers(bo)).toBeUndefined();
  });
});
