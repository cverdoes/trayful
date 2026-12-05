import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { GitLink } from './git/link.js';
import { Connections } from './play/connections.js';
import { Knocks } from './play/knocks.js';
import type { Limits } from './play/limits.js';
import type { Players } from './play/players.js';
import type { Workspace } from './projects/workspace.js';

/**
 * One base folder and everything served from it: its projects and open tables, its
 * players, its repository, and the live connections to it. A Trayful on someone's own
 * computer has exactly one; an extension may serve several, one per request.
 */
export interface Space {
  workspace: Workspace;
  /** Who may join: the players of this space, with their invites. */
  readonly players: Players;
  /** The repository of a git-backed space; undefined for a folder. */
  git?: GitLink;
  /** Addresses others reach this space at: the network's, a tunnel's or a public one. */
  shareBases: string[];
  /** The space's own address, told to agents; set once the server listens. */
  url: string;
  /** The live connections of each player, so one sent away can be cut off. */
  connections: Connections;
  /** Engines waiting for the host to let them in. */
  knocks: Knocks;
}

/**
 * Finds the space a request is for. A request that is for none, such as one for an
 * address nobody has a space at, gets undefined: the server answers it with a 404
 * before any route or other hook sees it.
 */
export type SpaceResolver = (request: FastifyRequest) => Space | undefined;

/** The space a request is for, once the server has found it; see `registerSpaces`. */
export type SpaceOf = (request: FastifyRequest) => Space;

export const NO_SPACE = 'There is nothing here.';

/**
 * Asks the resolver once for each request, ahead of every other hook, and answers a
 * request with no space with a 404. Everything after it reads the space back, so a
 * resolver is never asked twice, and no route can run for a request that has none.
 */
export function registerSpaces(app: FastifyInstance, resolve: SpaceResolver): SpaceOf {
  const found = new WeakMap<FastifyRequest, Space>();
  app.addHook('onRequest', async (request, reply) => {
    const space = resolve(request);
    if (!space) return reply.code(404).send({ error: NO_SPACE });
    found.set(request, space);
  });
  return (request) => {
    const space = found.get(request);
    if (!space) throw new Error('The space of a request was asked for before it was found.');
    return space;
  };
}

/**
 * A space for a workspace, and its repository when it has one. `limits` say how far it
 * may grow; left out, nothing is limited.
 */
export function openSpace(
  workspace: Workspace,
  git?: GitLink,
  limits?: (space: Space) => Limits,
): Space {
  const space: Space = {
    workspace,
    get players() {
      return workspace.players;
    },
    git,
    shareBases: [],
    url: '',
    connections: new Connections(),
    knocks: new Knocks(workspace.players),
  };
  if (limits) workspace.limits = limits(space);
  return space;
}
