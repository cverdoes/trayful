import { SetupError } from '@trayful/core';
import { allowed, allowedProject, caller, isTrustedOrigin } from '../play/access.js';
import { GitError } from '../git/git.js';
import { FreshError } from '../git/repository.js';
import {
  AuthoringError,
  ChangeRefused,
  ConflictError,
  SetupsInTheWay,
} from '../projects/authoring.js';
import { LimitError } from '../play/limits.js';
import { PlayerError } from '../play/players.js';
import { errorText } from '../play/errors.js';
import { PlaytestError } from '../play/playtestFiles.js';
import { ProjectLoadError } from '../play/session.js';
import { WEBHOOK_ROUTE } from './repository.js';
import { NOT_INVITED, routeOf, type RouteContext, type TableQuery } from './context.js';

/** API routes anyone may call, invited or not. Knocking asks the host, who decides. */
const OPEN = new Set(['/api/me', '/api/join', '/api/health', '/api/knock', WEBHOOK_ROUTE]);

/** The route that serves a project's images; see `registerFileRoutes`. */
const PROJECT_FILES = '/project-files/:project/*';

/**
 * Routes agents call with a token rather than a browser's cookies, and the webhook
 * that proves itself with a signature, so a request from another website gains
 * nothing a request from anywhere else would not.
 */
const TOKEN_ONLY = ['/mcp', WEBHOOK_ROUTE];

/**
 * Error replies, and who may reach which route, checked before any route runs. A table,
 * its images and its socket are for the host and the guests invited to it. The page
 * itself is not secret; without an invite it shows how to get one. Extensions name
 * more routes that are called with a token in `tokenRoutes`.
 */
export function registerGuards(
  { app, spaceOf, target }: RouteContext,
  tokenRoutes: readonly string[] = [],
): void {
  const tokenOnly = new Set([...TOKEN_ONLY, ...tokenRoutes]);
  app.setErrorHandler((err: Error, request, reply) => {
    // A new branch or project to confirm says which, so the page can ask about each.
    const fresh = err instanceof FreshError ? { fresh: err.fresh } : {};
    const status = statusFor(err);
    // The whole error, file paths and all, goes only to the server's own log.
    if (status >= 500) request.log.error(err);
    // A change setups stand in the way of names them, so the page can offer to change them too.
    const setups = err instanceof SetupsInTheWay ? { setups: err.setups } : {};
    // A change that would break the project lists its problems, so the page can explain them.
    const problems = err instanceof ChangeRefused ? { problems: err.problems } : {};
    void reply.code(status).send({ error: errorText(err), ...fresh, ...setups, ...problems });
  });

  app.addHook('onRequest', async (request, reply) => {
    const route = routeOf(request);
    // Changes must come from a Trayful page, not from another website open in the browser.
    if (
      request.method !== 'GET' &&
      !tokenOnly.has(route) &&
      !isTrustedOrigin(request, spaceOf(request).shareBases)
    ) {
      return reply.code(403).send({ error: 'Origin not allowed' });
    }
  });
  app.addHook('preHandler', async (request, reply) => {
    const route = routeOf(request);
    const who = caller(request, spaceOf(request).players);
    if (who.refused) {
      return reply
        .code(403)
        .send({ error: 'That secret lets nobody in any more. Knock to be let in again.' });
    }
    let ok = true;
    if (route === '/api/project' || route === '/api/table' || route === '/ws') {
      const { project, table } = target(request, request.query as TableQuery);
      ok = allowed(who, project, table);
    } else if (route === PROJECT_FILES) {
      ok = allowedProject(who, (request.params as { project: string }).project);
    } else if (route.startsWith('/api/') && !OPEN.has(route)) {
      ok = who.invited;
    }
    if (!ok) return reply.code(403).send({ error: NOT_INVITED });
  });
}

/** The HTTP status for an error a route threw: the caller's mistake, a conflict, or ours. */
function statusFor(err: Error): number {
  if (err instanceof ConflictError) return 409;
  if (err instanceof LimitError) return 403;
  const known =
    err instanceof ProjectLoadError ||
    err instanceof SetupError ||
    err instanceof PlayerError ||
    err instanceof AuthoringError ||
    err instanceof GitError ||
    err instanceof PlaytestError;
  return known ? 400 : 500;
}
