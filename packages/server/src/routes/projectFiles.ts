import { fileText, projectFiles, saveFileText } from '../projects/projectFiles.js';
import { addRules, deleteRules } from '../projects/rulesFiles.js';
import { deleteSetup, renameSetup, setDefaultSetup } from '../projects/setupFiles.js';
import { newName, projectFor, type ProjectQuery, type RenameBody } from './authoring.js';
import type { RouteContext } from './context.js';

/** The designer's Project and Rules pages: the project's own files as text, its setups and rules. */
export function registerProjectFileRoutes(ctx: RouteContext): void {
  registerFileTextRoutes(ctx);
  registerSetupRoutes(ctx);
  registerRulesRoutes(ctx);
}

type FileQuery = ProjectQuery & { file?: string };

function registerFileTextRoutes(ctx: RouteContext): void {
  const { app, hostOnly } = ctx;
  app.get<{ Querystring: ProjectQuery }>('/api/project-files', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const { workspace, projectId } = projectFor(ctx, request);
    return projectFiles(workspace.project(projectId));
  });

  app.get<{ Querystring: FileQuery }>('/api/project-files/text', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const { workspace, projectId } = projectFor(ctx, request);
    const { file } = request.query;
    if (!file) return reply.code(400).send({ error: 'Name the file as "file".' });
    return fileText(workspace, projectId, file);
  });

  app.put<{ Querystring: FileQuery; Body: { text?: unknown; baseHash?: unknown } | undefined }>(
    '/api/project-files/text',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, projectId } = projectFor(ctx, request);
      const { file } = request.query;
      const { text, baseHash } = request.body ?? {};
      if (!file) return reply.code(400).send({ error: 'Name the file as "file".' });
      if (typeof text !== 'string') {
        return reply.code(400).send({ error: 'Send the file\'s text as "text".' });
      }
      return saveFileText(workspace, projectId, file, {
        text,
        ...(typeof baseHash === 'string' ? { baseHash } : {}),
      });
    },
  );
}

function registerSetupRoutes(ctx: RouteContext): void {
  const { app, hostOnly } = ctx;
  app.post<{ Params: { id: string }; Querystring: ProjectQuery; Body: RenameBody | undefined }>(
    '/api/setups/:id/rename',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, projectId } = projectFor(ctx, request);
      const to = newName(request.body, reply);
      if (to === undefined) return;
      return renameSetup(workspace, projectId, request.params.id, to);
    },
  );

  app.delete<{ Params: { id: string }; Querystring: ProjectQuery }>(
    '/api/setups/:id',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, projectId } = projectFor(ctx, request);
      return deleteSetup(workspace, projectId, request.params.id);
    },
  );

  // The setup new tables start from; `null` lays everything out in rows.
  app.put<{ Querystring: ProjectQuery; Body: { setup?: unknown } | undefined }>(
    '/api/default-setup',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, projectId } = projectFor(ctx, request);
      const setup = request.body?.setup;
      if (setup !== null && typeof setup !== 'string') {
        return reply.code(400).send({ error: 'Send the setup\'s id, or null, as "setup".' });
      }
      return setDefaultSetup(workspace, projectId, setup);
    },
  );
}

/** Starting and deleting rules documents; their text is saved as any project file's. */
function registerRulesRoutes(ctx: RouteContext): void {
  const { app, hostOnly } = ctx;
  app.post<{ Querystring: ProjectQuery; Body: { title?: unknown } | undefined }>(
    '/api/rules',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, projectId } = projectFor(ctx, request);
      const title = request.body?.title;
      if (typeof title !== 'string') {
        return reply.code(400).send({ error: 'Give the rules a title as "title".' });
      }
      return addRules(workspace, projectId, title);
    },
  );

  app.delete<{ Querystring: FileQuery }>('/api/rules', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const { workspace, projectId } = projectFor(ctx, request);
    const { file } = request.query;
    if (!file) return reply.code(400).send({ error: 'Name the file as "file".' });
    return deleteRules(workspace, projectId, file);
  });
}
