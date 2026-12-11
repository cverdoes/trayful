import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpSessions } from '../../src/routes/mcpSessions.js';

// Sessions only tell workspaces apart, so any two objects will do.
const workspace = { name: 'one' };
const other = { name: 'other' };

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
}

/** A bare HTTP server that hands every MCP request to the sessions, as the route does. */
async function serve(sessions: McpSessions): Promise<{ http: Server; url: URL }> {
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    // As the route does: no stream for news nobody asked for.
    if (request.method === 'GET') {
      response.writeHead(405).end();
      return;
    }
    const id = request.headers['mcp-session-id'];
    const transport =
      typeof id === 'string'
        ? sessions.find(id, workspace, true)
        : await sessions.start(new McpServer({ name: 'test', version: '0' }), workspace, true);
    if (transport) await transport.handleRequest(request, response, await body(request));
    else response.writeHead(404).end();
  };
  const http = createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  const { port } = http.address() as AddressInfo;
  return { http, url: new URL(`http://127.0.0.1:${port}/mcp`) };
}

async function connect(url: URL): Promise<string> {
  const transport = new StreamableHTTPClientTransport(url);
  await new Client({ name: 'test', version: '0' }).connect(transport);
  return transport.sessionId!;
}

describe('MCP sessions', () => {
  let http: Server | undefined;
  afterEach(() => {
    vi.restoreAllMocks();
    http?.close();
  });

  it('keeps a session for its workspace and its kind of caller only', async () => {
    const sessions = new McpSessions();
    const served = await serve(sessions);
    http = served.http;
    const id = await connect(served.url);
    expect(sessions.find(id, workspace, true)).toBeDefined();
    expect(sessions.find(id, other, true)).toBeUndefined();
    expect(sessions.find(id, workspace, false)).toBeUndefined();
    expect(sessions.find('made-up', workspace, true)).toBeUndefined();
    await sessions.closeAll();
    expect(sessions.size).toBe(0);
  });

  it('closes the least used session past the limit, and those left idle', async () => {
    const sessions = new McpSessions(2, 60_000);
    const served = await serve(sessions);
    http = served.http;
    const first = await connect(served.url);
    const second = await connect(served.url);
    await connect(served.url);
    expect(sessions.size).toBe(2);
    expect(sessions.find(first, workspace, true)).toBeUndefined();
    expect(sessions.find(second, workspace, true)).toBeDefined();

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 120_000);
    const fresh = await connect(served.url);
    expect(sessions.size).toBe(1);
    expect(sessions.find(fresh, workspace, true)).toBeDefined();
    await sessions.closeAll();
  });
});
