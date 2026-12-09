import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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

describe('MCP rules tools', () => {
  let workspace: Workspace;
  let client: Client;
  let dir: string;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as ToolResult;
    return { ...result, text: result.content[0]?.text ?? '' };
  };

  beforeEach(async () => {
    dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-rules-')), 'game');
    await cp(examplePath('harvest-moon'), dir, { recursive: true });
    workspace = await Workspace.open(dir, { watch: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
  });
  afterEach(() => workspace.close());

  it('reads every rules document, each after its file', async () => {
    const { text } = await call('read_rules');
    expect(text).toMatch(/^<!-- rules\/rules\.md -->\n# Harvest Moon rules/);
    expect(text).toContain('<!-- rules/turn-summary.md -->\n# Turn summary');
  });

  it('starts a document named after its heading, replaces it, and deletes it', async () => {
    const started = await call('write_rules', { markdown: '# Scoring aid\n\nGrain is 1 point.\n' });
    expect(started.text).toContain('rules/scoring-aid.md');
    await call('write_rules', {
      file: 'rules/scoring-aid.md',
      markdown: '# Scoring aid\n\nCoins too.\n',
    });
    expect(await readFile(path.join(dir, 'rules/scoring-aid.md'), 'utf8')).toBe(
      '# Scoring aid\n\nCoins too.\n',
    );
    expect(workspace.active.view().rules.map((r) => r.title)).toContain('Scoring aid');
    await call('delete_rules', { file: 'rules/scoring-aid.md' });
    expect(existsSync(path.join(dir, 'rules/scoring-aid.md'))).toBe(false);
  });

  it('refuses to write a file that is not one of the rules', async () => {
    const result = await call('write_rules', { file: 'notes.md', markdown: '# Notes' });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/not one of the project/);
  });

  it('says so when a project has no rules', async () => {
    await call('delete_rules', { file: 'rules/rules.md' });
    await call('delete_rules', { file: 'rules/turn-summary.md' });
    expect((await call('read_rules')).text).toMatch(/no rules yet/);
  });
});
