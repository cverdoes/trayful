import { cp, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMcpServer } from '../../src/mcp/server.js';
import { readTray, saveTray } from '../../src/projects/tray.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

const LINK = 'https://docs.google.com/spreadsheets/d/abc123/edit';

describe('MCP pull_sheet', () => {
  let workspace: Workspace;
  let client: Client;
  let dir: string;

  const call = async (args: Record<string, unknown>) => {
    const result = (await client.callTool({ name: 'pull_sheet', arguments: args })) as ToolResult;
    return { ...result, text: result.content[0]?.text ?? '' };
  };

  beforeEach(async () => {
    dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-sheet-')), 'game');
    await cp(examplePath('starter'), dir, { recursive: true });
    workspace = await Workspace.open(dir, { watch: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await workspace.close();
  });

  it('pulls every entry of a type that names a sheet, and says which files changed', async () => {
    const id = workspace.active.projectId;
    const { tables } = await readTray(workspace, id, 'card');
    await saveTray(workspace, id, 'card', {
      entries: [{ deck: 'cards', from: 'data/cards.csv', sheet: LINK }],
      tables,
    });
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response('title,text,value\nRaid,Take one.,2\n', {
          headers: { 'content-type': 'text/csv' },
        }),
      ),
    );
    const pulled = await call({ type: 'card' });
    expect(pulled.text).toMatch(/^Pulled data\/cards.csv from Google Sheets/);
    expect(await readFile(path.join(dir, 'data/cards.csv'), 'utf8')).toContain('Raid');
  });

  it('says when no entry names a sheet', async () => {
    const result = await call({ type: 'card' });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/No entry of "card" names a sheet/);
    expect((await call({ type: 'card', entry: 0 })).text).toMatch(/names a sheet/);
  });
});
