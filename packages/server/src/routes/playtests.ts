import { deletePlaytest } from '../play/playtestFiles.js';
import { listPlaytests, readPlaytestLog } from '../play/playtestReading.js';
import type { RouteContext, TableQuery } from './context.js';

/**
 * The host's playtests: starting, ending or throwing away one at a table, and reading the logs back on
 * the Playtests page, or deleting them. Guests see only that a playtest is running, over
 * the socket.
 */
export function registerPlaytestRoutes({
  app,
  spaceOf,
  sessionFor,
  identify,
  hostOnly,
}: RouteContext): void {
  app.post<{ Body: TableQuery | undefined }>('/api/playtest/start', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const session = await sessionFor(request, request.body ?? {});
    const { player } = await identify(request);
    const playtest = await spaceOf(request).workspace.startPlaytest(session, player?.id);
    return { id: playtest.id };
  });
  app.post<{ Body: TableQuery | undefined }>('/api/playtest/end', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const session = await sessionFor(request, request.body ?? {});
    const { player } = await identify(request);
    const ended = await session.playtests.end(player?.id);
    return { id: ended.id, changes: ended.changes };
  });

  app.post<{ Body: TableQuery | undefined }>('/api/playtest/discard', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    const session = await sessionFor(request, request.body ?? {});
    const { player } = await identify(request);
    return { id: await session.playtests.discard(player?.id) };
  });

  app.get<{ Querystring: { project?: string } }>('/api/playtests', async (request, reply) => {
    if (hostOnly(request, reply)) return;
    return listPlaytests(spaceOf(request).workspace.project(request.query.project).dir);
  });
  app.get<{ Params: { id: string }; Querystring: { project?: string } }>(
    '/api/playtests/:id',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const dir = spaceOf(request).workspace.project(request.query.project).dir;
      return readPlaytestLog(dir, request.params.id, { moves: true });
    },
  );
  app.delete<{ Params: { id: string }; Querystring: { project?: string } }>(
    '/api/playtests/:id',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace } = spaceOf(request);
      const file = await deletePlaytest(
        workspace.project(request.query.project).dir,
        request.params.id,
      );
      workspace.replays.forget(file);
      return { id: request.params.id };
    },
  );
  app.get<{ Params: { id: string }; Querystring: { project?: string; step?: string } }>(
    '/api/playtests/:id/replay',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace } = spaceOf(request);
      const dir = workspace.project(request.query.project).dir;
      return workspace.replays.frame(dir, request.params.id, Number(request.query.step ?? 0));
    },
  );
}
