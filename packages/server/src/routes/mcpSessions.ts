import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

/** How many MCP sessions one workspace keeps open; one more closes the least used. */
const MAX_SESSIONS = 16;
/** How long an MCP session nobody uses stays open. */
const SESSION_IDLE_MS = 60 * 60_000;

interface Open {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  /** The workspace it was started in. */
  workspace: object;
  /** Whether it was started from this computer, so only such requests may go on with it. */
  local: boolean;
  used: number;
}

/**
 * The MCP sessions open over HTTP. Each agent gets one when it connects, so who it
 * joined the table as lasts from one request to the next. A session belongs to the
 * workspace it was started in, and to a caller on this computer or elsewhere, so its
 * id is no use anywhere else. Sessions nobody uses close after a while.
 */
export class McpSessions {
  private readonly open = new Map<string, Open>();

  constructor(
    private readonly max = MAX_SESSIONS,
    private readonly idleMs = SESSION_IDLE_MS,
  ) {}

  /** The open session an id names, for a request to this workspace from this kind of caller. */
  find(id: string, workspace: object, local: boolean): StreamableHTTPServerTransport | undefined {
    const open = this.open.get(id);
    if (open?.workspace !== workspace || open.local !== local) return undefined;
    open.used = Date.now();
    return open.transport;
  }

  /**
   * Connects a new MCP server to a transport that keeps it as a session once the
   * client's `initialize` went through.
   */
  async start(
    server: McpServer,
    workspace: object,
    local: boolean,
  ): Promise<StreamableHTTPServerTransport> {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      enableJsonResponse: true,
      onsessioninitialized: (id) => {
        this.makeRoom(workspace);
        this.open.set(id, { server, transport, workspace, local, used: Date.now() });
      },
      onsessionclosed: (id) => this.close(id),
    });
    await server.connect(transport);
    return transport;
  }

  /** Closes every session, as the server stops. */
  async closeAll(): Promise<void> {
    await Promise.all([...this.open.keys()].map((id) => this.close(id)));
  }

  /** How many sessions are open, for tests. */
  get size(): number {
    return this.open.size;
  }

  private async close(id: string): Promise<void> {
    const open = this.open.get(id);
    if (!open) return;
    this.open.delete(id);
    await open.server.close();
  }

  /** Closes sessions left idle, then the least used of a workspace that has too many. */
  private makeRoom(workspace: object): void {
    const now = Date.now();
    for (const [id, open] of this.open) if (now - open.used > this.idleMs) void this.close(id);
    const mine = [...this.open].filter(([, o]) => o.workspace === workspace);
    mine.sort(([, a], [, b]) => a.used - b.used);
    for (const [id] of mine.slice(0, Math.max(0, mine.length - this.max + 1))) void this.close(id);
  }
}
