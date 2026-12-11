import type { FastifyReply, FastifyRequest } from 'fastify';
import { isHostRequest, isLocalRequest } from '../play/access.js';
import { checkLimits } from '../play/limits.js';
import { EDITING_TOOLS } from '../mcp/authoring.js';
import { createMcpServer } from '../mcp/server.js';
import { IMAGE_BODY_LIMIT } from './assets.js';
import type { RouteContext } from './context.js';
import { McpSessions } from './mcpSessions.js';

/**
 * MCP over Streamable HTTP, on the workspace of the request's space. Each agent gets a
 * session when it connects, so the player it joined as lasts between its requests.
 * `files` are the folders an agent on this computer may copy images from.
 */
export function registerMcp(ctx: RouteContext, files: readonly string[] = []): void {
  const { app } = ctx;
  const sessions = new McpSessions();
  app.addHook('onClose', () => sessions.closeAll());
  // Agents run on the host's computer; MCP is never offered through a tunnel or the
  // network, except to the owner's agents in owner mode. Turned away before the body is
  // read, so nobody else gets to send a large one.
  const onRequest = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isHostRequest(request)) return app.access.refuseMcp(request, reply);
  };
  app.post(
    '/mcp',
    // An image sent as base64 is as large as one the designer takes.
    { bodyLimit: IMAGE_BODY_LIMIT, onRequest },
    async (request, reply) => {
      const { workspace, url, git } = ctx.spaceOf(request);
      await checkLimits(workspace.limits, { kind: 'agent' });
      const tool = calledTool(request.body);
      if (git && tool && EDITING_TOOLS.has(tool)) git.journal.note('agent', tool);
      const local = isLocalRequest(request);
      const id = sessionId(request);
      if (id !== undefined) {
        const transport = sessions.find(id, workspace, local);
        if (!transport) return gone(reply);
        reply.hijack();
        return transport.handleRequest(request.raw, reply.raw, request.body);
      }
      // Only an agent on this computer reads its files: never the owner's agent from elsewhere.
      const mcp = createMcpServer(workspace, { url, git, files: local ? files : [] });
      const transport = await sessions.start(mcp, workspace, local);
      reply.hijack();
      await transport.handleRequest(request.raw, reply.raw, request.body);
      // Anything but an initialize is refused without a session, and leaves none open.
      if (transport.sessionId === undefined) await mcp.close();
    },
  );
  app.delete('/mcp', { onRequest }, async (request, reply) => {
    const id = sessionId(request);
    const transport =
      id === undefined
        ? undefined
        : sessions.find(id, ctx.spaceOf(request).workspace, isLocalRequest(request));
    if (!transport) return gone(reply);
    reply.hijack();
    return transport.handleRequest(request.raw, reply.raw);
  });
  // Nothing is sent to agents unasked, so there is no stream to open.
  app.get('/mcp', (_req, reply) =>
    reply.code(405).header('allow', 'POST, DELETE').send({ error: 'Use POST for MCP requests.' }),
  );
}

/** The MCP session a request goes on with, if it names one. */
function sessionId(request: FastifyRequest): string | undefined {
  const id = request.headers['mcp-session-id'];
  return typeof id === 'string' ? id : undefined;
}

/** The answer to a session that is not open, which tells the client to start a new one. */
function gone(reply: FastifyReply): FastifyReply {
  return reply.code(404).send({
    jsonrpc: '2.0',
    error: { code: -32001, message: 'Session not found. Connect again.' },
    id: null,
  });
}

/** The tool an MCP request calls, if it calls one. */
function calledTool(body: unknown): string | undefined {
  const call = body as { method?: unknown; params?: { name?: unknown } } | null;
  if (call?.method !== 'tools/call') return undefined;
  return typeof call.params?.name === 'string' ? call.params.name : undefined;
}
