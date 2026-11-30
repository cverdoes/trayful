// Where the host's browser uploads an export an agent asked for (see `export_components`).
import type { RouteContext, TableQuery } from './context.js';

/** Exports at 600 dpi of a large box run to hundreds of megabytes. */
const EXPORT_BODY_LIMIT = 1024 * 1024 * 1024;

export function registerExportRoutes(ctx: RouteContext): void {
  const { app, hostOnly, sessionFor } = ctx;
  void app.register((scope, _options, done) => {
    // The ZIP file as sent, kept as bytes.
    scope.addContentTypeParser('application/zip', { parseAs: 'buffer' }, (_request, body, done) =>
      done(null, body),
    );
    scope.post<{ Querystring: TableQuery & { id?: string }; Body: Buffer }>(
      '/api/exports',
      { bodyLimit: EXPORT_BODY_LIMIT },
      async (request, reply) => {
        if (hostOnly(request, reply)) return;
        const session = await sessionFor(request, request.query);
        if (!request.query.id || !session.pictures.deliver(request.query.id, request.body)) {
          return reply.code(404).send({ error: 'No agent is waiting for that export any more.' });
        }
        return { ok: true };
      },
    );
    done();
  });
}
