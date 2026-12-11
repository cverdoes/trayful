import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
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

describe('MCP playtest tools', () => {
  let workspace: Workspace;
  let client: Client;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as ToolResult;
    return { ...result, text: result.content[0]?.text ?? '' };
  };

  beforeEach(async () => {
    const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-playtests-')), 'game');
    await cp(examplePath('harvest-moon'), dir, {
      recursive: true,
      filter: (src) => path.basename(src) !== 'tables',
    });
    workspace = await Workspace.open(dir, { watch: false, agentPace: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await client.callTool({ name: 'join_table', arguments: { name: 'Claude' } });
  });
  afterEach(() => workspace.close());

  it('records a playtest and reads it back', async () => {
    const started = await call('start_playtest');
    const id = /"([^"]+)"/.exec(started.text)![1]!;
    expect(started.text).toContain('at table "table-1"');
    await call('move', { ids: ['coins'], to: [0, 0] });
    expect((await call('add_note', { text: 'Coins feel scarce', about: ['coins'] })).text).toBe(
      'Noted in the playtest log.',
    );
    expect((await call('end_playtest')).text).toBe(
      `Ended playtest "${id}" after 1 change. Read it with read_playtest.`,
    );

    const { playtests } = JSON.parse((await call('list_playtests')).text);
    expect(playtests).toMatchObject([
      { id, table: 'table-1', recording: false, players: ['Claude'], changes: 1, notes: 1 },
    ]);
    const short = JSON.parse((await call('read_playtest', { id })).text);
    expect(short.timeline.map((t: { text: string }) => t.text)).toEqual([
      'Claude noted: Coins feel scarce',
      'The playtest ended',
    ]);
    const full = JSON.parse((await call('read_playtest', { id, moves: true })).text);
    expect(full.timeline[0].text).toMatch(/^Claude moved/);
  });

  it('lists the logs it cannot read apart', async () => {
    await mkdir(path.join(workspace.active.project.dir, 'playtests'), { recursive: true });
    await writeFile(path.join(workspace.active.project.dir, 'playtests', 'broken.jsonl'), '{}\n');
    expect(JSON.parse((await call('list_playtests')).text)).toEqual({
      playtests: [],
      unreadable: ['broken'],
    });
  });

  it('explains what it cannot do', async () => {
    expect(await call('end_playtest')).toMatchObject({ isError: true });
    const note = await call('add_note', { text: 'Too early' });
    expect(note).toMatchObject({ isError: true });
    expect(note.text).toContain('only while a playtest runs');
    const missing = await call('read_playtest', { id: 'nope' });
    expect(missing).toMatchObject({ isError: true });
    expect(missing.text).toContain('There is no playtest "nope"');
  });
});
