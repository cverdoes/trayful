import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { ExportRequest, ServerMessage } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { printAddress } from '../../src/mcp/exports.js';
import { frameText } from '../../src/routes/frames.js';
import { startServer, type RunningServer } from '../../src/server.js';
import { examplePath } from '../paths.js';

/** A ZIP archive with its files stored as they are, as the browser's export writes them. */
function storedZip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const [nameBytes, data] = [Buffer.from(name), Buffer.from(text)];
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, data);
    directory.push(entry, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

describe('printAddress', () => {
  it('fills in the print page with the choices given, leaving out the rest', () => {
    expect(
      printAddress('http://localhost:5174', 'my-game', {
        kind: 'print',
        paper: 'letter',
        bleed: 3,
        only: ['event-card.storm', 'coins'],
      }),
    ).toBe(
      'http://localhost:5174/?project=my-game&print&paper=letter&bleed=3&only=event-card.storm%2Ccoins',
    );
  });
});

describe('export_components', () => {
  let server: RunningServer;
  let project: string;
  let client: Client;
  let browser: WebSocket | undefined;
  const asked: ExportRequest[] = [];

  /** A browser on the host's computer that answers every export with `files`. */
  async function hostBrowser(files: () => Record<string, string>): Promise<void> {
    const socket = new WebSocket(server.url.replace('http', 'ws') + '/ws');
    browser = socket;
    socket.on('message', (data) => {
      const message = JSON.parse(frameText(data)) as ServerMessage;
      if (message.type !== 'export-request') return;
      asked.push(message.export);
      socket.send(JSON.stringify({ type: 'export-started', id: message.id }));
      void fetch(`${server.url}/api/exports?id=${message.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/zip' },
        body: storedZip(files()),
      });
    });
    // The table is open in the browser once its first state arrives.
    await new Promise((resolve) => socket.once('message', resolve));
  }

  async function exportComponents(args: Record<string, unknown>) {
    const result = (await client.callTool({
      name: 'export_components',
      arguments: args,
    })) as ToolResult;
    return { ...result, text: result.content[0]?.text ?? '' };
  }

  beforeEach(async () => {
    project = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-export-')), 'game');
    await cp(examplePath('harvest-moon'), project, {
      recursive: true,
      filter: (src) => path.basename(src) !== 'tables',
    });
    server = await startServer({ projectDir: project, port: 0, seed: 3, appDir: '/nonexistent' });
    client = new Client({ name: 'test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)));
    asked.length = 0;
  });

  afterEach(async () => {
    await client.close();
    browser?.close();
    browser = undefined;
    await server.close();
  });

  it('answers print with the address of a ready print page', async () => {
    const result = await exportComponents({ kind: 'print', copies: 'designs' });
    expect(result.text).toMatch(/^http:\/\/.+\/\?project=game&print&copies=designs$/);
  });

  it("saves the pictures the host's browser draws in the project's exports folder", async () => {
    let files: Record<string, string> = { 'coins/coins.png': 'png 1', 'd6/d6.png': 'png 2' };
    await hostBrowser(() => files);
    const result = await exportComponents({ kind: 'images', only: ['coins', 'd6'], dpi: 150 });
    expect(result.isError).toBeFalsy();
    expect(result.text).toContain('Saved 2 files in exports/images');
    expect(asked).toEqual([{ kind: 'images', only: ['coins', 'd6'], dpi: 150 }]);
    expect(await readFile(path.join(project, 'exports/images/coins/coins.png'), 'utf8')).toBe(
      'png 1',
    );

    // The next export of a kind replaces the last.
    files = { 'coins/coins.png': 'png 3' };
    await exportComponents({ kind: 'images', only: ['coins'] });
    expect(existsSync(path.join(project, 'exports/images/d6/d6.png'))).toBe(false);
  });

  it('refuses an export whose files would land outside its folder', async () => {
    await hostBrowser(() => ({ '../../trayful.yaml': 'name: Broken' }));
    const result = await exportComponents({ kind: 'sheets' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('outside the project');
    expect(await readFile(path.join(project, 'trayful.yaml'), 'utf8')).not.toContain('Broken');
  });

  it('says so when no browser has the table open', async () => {
    const result = await exportComponents({ kind: 'sheets' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('Open the table in a browser first');
  });

  it('turns away an upload nobody is waiting for', async () => {
    const response = await fetch(`${server.url}/api/exports?id=nobody`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip' },
      body: storedZip({ 'a.png': 'x' }),
    });
    expect(response.status).toBe(404);
  });
});
