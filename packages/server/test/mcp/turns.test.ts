import { cp, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMcpServer } from '../../src/mcp/server.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

describe('MCP turn tools', () => {
  let workspace: Workspace;
  let client: Client;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as ToolResult;
    const text = result.content[0]?.text ?? '';
    return { ...result, text, json: () => JSON.parse(text) as Record<string, unknown> };
  };
  const turn = () => workspace.active.engine.state.turn;

  beforeEach(async () => {
    const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-turns-')), 'game');
    const example = examplePath('harvest-moon');
    await cp(example, dir, { recursive: true, filter: (src) => path.basename(src) !== 'tables' });
    workspace = await Workspace.open(dir, { watch: false });
    await workspace.players.join('Ann', 'guest');
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await client.callTool({ name: 'join_table', arguments: { name: 'Claude' } });
  });
  afterEach(() => workspace.close());

  it('starts turns only while a playtest records, or with the playtest', async () => {
    expect((await call('set_turn')).text).toMatch(/start a playtest first/);
    workspace.active.act('claude', { type: 'addSurface', id: 'red', seat: true });
    workspace.active.act('claude', { type: 'sit', surface: 'red', player: 'ann' });
    expect((await call('start_playtest', { turns: true })).text).toContain('keeping turns');
    expect(turn()).toEqual({ round: 1, player: 'ann' });
    await call('end_playtest');
    expect(turn()).toBeUndefined();
  });

  it('starts turns, passes them on, describes them and stops', async () => {
    await call('start_playtest');
    const started = await call('set_turn', { order: ['claude', 'ann'] });
    expect(started.json().turn).toEqual({ round: 1, player: 'claude', order: ['claude', 'ann'] });
    expect((await call('describe_table')).text).toContain(
      'Round 1, your turn. Turns are a reminder only: anyone may move at any time. Turn order: claude, ann.',
    );
    await call('end_turn');
    expect(turn()).toMatchObject({ round: 1, player: 'ann' });
    await call('set_turn', { everyone: true, round: 3 });
    expect(turn()).toEqual({ round: 3, order: ['claude', 'ann'] });
    expect((await call('set_turn', { player: 'ann', everyone: true })).isError).toBe(true);
    expect((await call('set_turn', { stop: true })).json().turn).toBeNull();
    expect((await call('end_turn')).isError).toBe(true);
  });

  it('waits until it is the agent’s turn, telling what happened meanwhile', async () => {
    await call('start_playtest');
    await call('set_turn', { order: ['ann', 'claude'] });
    const { next } = (await call('wait_for_events', { seconds: 0 })).json();
    const waiting = call('wait_for_events', { since: next, seconds: 5, until: 'my-turn' });
    setTimeout(() => {
      workspace.active.act('ann', { type: 'shuffle', id: 'deck:actions' });
      workspace.active.act('ann', { type: 'endTurn' });
    }, 50);
    const page = (await waiting).json() as { yourTurn: boolean; events: { kind: string }[] };
    expect(page.yourTurn).toBe(true);
    expect(page.events.map((e) => e.kind)).toEqual(['changed', 'changed', 'turn']);
    expect(page.events.at(-1)).toMatchObject({ kind: 'turn', round: 1, player: 'claude' });

    // Already its turn: it answers at once.
    const now = (await call('wait_for_events', { seconds: 5, until: 'my-turn' })).json();
    expect(now).toMatchObject({ yourTurn: true, events: [] });
  });

  it('writes each turn to the playtest log, and sums them up', async () => {
    await call('start_playtest');
    await call('set_turn', { order: ['claude', 'ann'] });
    await call('end_turn');
    await call('end_turn');
    await call('set_turn', { stop: true });
    await call('end_playtest');
    const { playtests } = (await call('list_playtests')).json() as {
      playtests: { id: string }[];
    };
    const reading = (await call('read_playtest', { id: playtests[0]!.id })).json() as {
      turns: unknown;
      timeline: { text: string }[];
    };
    expect(reading.turns).toMatchObject({
      rounds: 2,
      players: [
        { name: 'Claude', turns: 2 },
        { name: 'Ann', turns: 1 },
      ],
    });
    expect(reading.timeline.map((e) => e.text)).toEqual(
      expect.arrayContaining(["Round 1: Claude's turn", "Round 1: Ann's turn", 'Turns stopped']),
    );
    const moves = (await call('read_playtest', { id: playtests[0]!.id, moves: true })).json() as {
      timeline: { text: string }[];
    };
    const texts = moves.timeline.map((e) => e.text);
    expect(texts).toContain('Claude passed the turn to Ann, round 1');
    expect(texts).not.toContain("Round 1: Ann's turn");
  });
});
