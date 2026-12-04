import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FastifyReply } from 'fastify';
import { isHostRequest, isLocalRequest } from '../play/access.js';
import { checkLimits } from '../play/limits.js';
import { EDITING_TOOLS } from '../mcp/authoring.js';
import { createMcpServer } from '../mcp/server.js';
import { IMAGE_BODY_LIMIT } from './assets.js';
import type { RouteContext } from './context.js';

/**
 * MCP over Streamable HTTP, stateless: each request gets its own server object, on the
 * workspace of the request's space. `files` are the folders an agent on this computer
 * may copy images from.
 */
export function registerMcp(ctx: RouteContext, files: readonly string[] = []): void {
  const { app } = ctx;
  app.post(
    '/mcp',
    {
      // An image sent as base64 is as large as one the designer takes.
      bodyLimit: IMAGE_BODY_LIMIT,
      // Agents run on the host's computer; MCP is never offered through a tunnel or the
      // network, except to the owner's agents in owner mode. Turned away before the
      // body is read, so nobody else gets to send a large one.
      onRequest: async (request, reply) => {
        if (!isHostRequest(request)) return app.access.refuseMcp(request, reply);
      },
    },
    async (request, reply) => {
      const { workspace, url, git } = ctx.spaceOf(request);
      await checkLimits(workspace.limits, { kind: 'agent' });
      const tool = calledTool(request.body);
      if (git && tool && EDITING_TOOLS.has(tool)) git.journal.note('agent', tool);
      // Only an agent on this computer reads its files: never the owner's agent from elsewhere.
      const mcp = createMcpServer(workspace, {
        url,
        git,
        files: isLocalRequest(request) ? files : [],
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      reply.hijack();
      reply.raw.on('close', () => {
        void transport.close();
        void mcp.close();
      });
      await mcp.connect(transport);
      await transport.handleRequest(request.raw, reply.raw, request.body);
    },
  );
  const notAllowed = async (_req: unknown, reply: FastifyReply) =>
    reply.code(405).header('allow', 'POST').send({ error: 'Use POST for MCP requests.' });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}

/** The tool an MCP request calls, if it calls one. */
function calledTool(body: unknown): string | undefined {
  const call = body as { method?: unknown; params?: { name?: unknown } } | null;
  if (call?.method !== 'tools/call') return undefined;
  return typeof call.params?.name === 'string' ? call.params.name : undefined;
}
