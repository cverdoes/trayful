import { allowed, caller, isLocalRequest } from '../play/access.js';
import { saveSetup } from '../projects/savedSetups.js';
import type { RouteContext, TableQuery } from './context.js';
import type { NewTableOptions } from '@trayful/core';

/** Projects and tables: viewing them, and the host's table menu. */
export function registerTableRoutes(ctx: RouteContext): void {
  registerProjectViews(ctx);
  registerTableMenu(ctx);
}

/** The projects, a table and its project as the browser loads them. */
function registerProjectViews({
  app,
  spaceOf,
  identify,
  sessionFor,
  hostOnly,
}: RouteContext): void {
  app.get('/api/health', (request) => {
    const { workspace } = spaceOf(request);
    // A git-backed Trayful waits with no project until a repository is connected.
    if (!workspace.ready) return { ok: true, waiting: true };
    return {
      ok: true,
      project: workspace.active.project.manifest.name,
      table: workspace.active.tableName,
      ...(isLocalRequest(request) ? { root: workspace.root } : {}),
    };
  });
  app.get('/api/projects', async (request) => {
    const { workspace, players } = spaceOf(request);
    const who = caller(request, players);
    const projects = await Promise.all(
      workspace.projects().map(async (entry) => ({
        id: entry.id,
        name: entry.project?.manifest.name ?? entry.id,
        problems: entry.problems,
        tables: (entry.project ? await workspace.tables(entry.id) : []).filter((t) =>
          allowed(who, entry.id, t),
        ),
      })),
    );
    // Guests see only the tables they were invited to.
    return who.local ? projects : projects.filter((p) => p.tables.length);
  });
  app.get<{ Querystring: TableQuery }>('/api/project', async (request) =>
    (await sessionFor(request, request.query)).view(),
  );
  app.get<{ Querystring: TableQuery }>('/api/table', async (request) => {
    const { player } = await identify(request);
    return (await sessionFor(request, request.query)).viewFor(player?.id);
  });
  // Every component with its text, for print-and-play: the host's view only.
  app.get<{ Querystring: { project?: string } }>('/api/components', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    return spaceOf(request).workspace.project(request.query.project).components;
  });
}

/** New projects, and new, duplicated, renamed and deleted tables, for the table menu in the browser. */
function registerTableMenu({ app, spaceOf, sessionFor, hostOnly }: RouteContext): void {
  app.post<{ Body: { name?: string; empty?: boolean } | undefined }>(
    '/api/projects',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const name = request.body?.name?.trim();
      if (!name) return reply.code(400).send({ error: 'Give the new project a name.' });
      const empty = request.body?.empty === true;
      const entry = await spaceOf(request).workspace.createProject(name, { empty });
      return { id: entry.id, name };
    },
  );

  app.post<{
    Body: (NewTableOptions & { project?: string; name?: string; from?: string }) | undefined;
  }>('/api/tables', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const { workspace } = spaceOf(request);
    const { project = workspace.active.projectId, name, from, ...made } = request.body ?? {};
    if (!name) return reply.code(400).send({ error: 'Give the new table a name.' });
    if ((await workspace.tables(project)).includes(name)) {
      return reply.code(400).send({ error: `There is already a table "${name}".` });
    }
    const session = from
      ? await workspace.duplicateTable(project, from, name)
      : await workspace.table(project, name, {
          setup: made.setup,
          ...(Number.isInteger(made.players) ? { players: made.players } : {}),
        });
    return { project: session.projectId, table: session.tableName };
  });
  app.post<{ Body: { project?: string; from?: string; to?: string } | undefined }>(
    '/api/tables/rename',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace } = spaceOf(request);
      const { project = workspace.active.projectId, from, to } = request.body ?? {};
      if (!from || !to) return reply.code(400).send({ error: 'Give the table and its new name.' });
      const session = await workspace.renameTable(project, from, to);
      return { project: session.projectId, table: session.tableName };
    },
  );
  // The table as it lies now, written down as a setup in the project's files.
  app.post<{ Body: (TableQuery & { name?: string; replace?: boolean }) | undefined }>(
    '/api/setups',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { name, replace, ...query } = request.body ?? {};
      if (!name?.trim()) return reply.code(400).send({ error: 'Give the setup a name.' });
      const session = await sessionFor(request, query);
      const state = session.engine.state;
      return saveSetup(spaceOf(request).workspace, session.projectId, state, {
        name,
        replace: replace === true,
      });
    },
  );
  app.delete<{ Querystring: { project?: string; name: string } }>(
    '/api/tables',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace } = spaceOf(request);
      await workspace.deleteTable(
        request.query.project ?? workspace.active.projectId,
        request.query.name,
      );
      return { ok: true };
    },
  );
}
