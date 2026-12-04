import { readDoc } from '../shipped/docs.js';
import type { RouteContext } from './context.js';

/**
 * The documentation that ships with Trayful, as Markdown, for the app's help pages:
 * the same files agents read as `trayful://docs`, so a page matches the installed version.
 */
export function registerDocRoutes({ app }: RouteContext): void {
  app.get<{ Params: { '*': string } }>('/api/docs/*', async (request, reply) => {
    try {
      const text = await readDoc(request.params['*']);
      return await reply.type('text/markdown; charset=utf-8').send(text);
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });
}
