import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { printAddress } from '../../src/mcp/printing.js';
import { createMcpServer } from '../../src/mcp/server.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

describe('printAddress', () => {
  it('fills in the print page with the choices given, leaving out the rest', () => {
    expect(
      printAddress('http://localhost:5174', 'my-game', {
        paper: 'letter',
        bleed: 3,
        only: ['event-card.storm', 'coins'],
      }),
    ).toBe(
      'http://localhost:5174/?project=my-game&print&paper=letter&bleed=3&only=event-card.storm%2Ccoins',
    );
  });
});

describe('print_page', () => {
  it('answers with the address of the active project’s print page', async () => {
    const workspace = await Workspace.open(examplePath('harvest-moon'), { watch: false });
    const server = createMcpServer(workspace, { url: 'http://localhost:5174' });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(clientSide);
    const result = (await client.callTool({
      name: 'print_page',
      arguments: { copies: 'designs' },
    })) as { content: { text: string }[] };
    expect(result.content[0]!.text).toBe(
      'http://localhost:5174/?project=harvest-moon&print&copies=designs',
    );
    await client.close();
    await workspace.close();
  });
});
