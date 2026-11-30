import { CommandError } from '@trayful/core';
import { caller, cookie, PLAYER_COOKIE, type Caller } from '../play/access.js';
import { emptyHand } from '../play/hands.js';
import { KnockError } from '../play/knocks.js';
import { tableKey, type Player } from '../play/players.js';
import type { Space } from '../space.js';
import type { RouteContext, TableQuery } from './context.js';

/**
 * Guests coming back when their browser no longer proves who they are, such as after
 * the table's address changed: asking the host to be let back in, and return links the
 * host makes. Also the host emptying the hand of a guest who is not coming back.
 */
export function registerReturning(ctx: RouteContext): void {
  registerComeBack(ctx);
  registerReturnLinks(ctx);
  registerEmptyHand(ctx);
}

/**
 * The guests of the caller's invited tables whom they may say they are: everyone but
 * themselves who does not have a table open right now. Never the host, agents or engines.
 */
export function returningGuests(space: Space, who: Caller): Player[] {
  if (who.local) return [];
  return space.players
    .guestsOf(who.tables)
    .filter((p) => p.id !== who.player?.id && !space.connections.has(p.id));
}

/** Someone with an invite says they are a guest who played here before; the host decides. */
function registerComeBack({ app, spaceOf, target }: RouteContext): void {
  app.post<{ Body: (TableQuery & { player?: string }) | undefined }>(
    '/api/rejoin',
    async (request, reply) => {
      const space = spaceOf(request);
      const who = caller(request, space.players);
      const { project, table } = target(request, request.body ?? {});
      // Only a guest of the very table named, which this browser was invited to.
      const key = tableKey(project, table);
      const guest = returningGuests(space, who).find(
        (p) => p.id === request.body?.player && space.players.tablesOf(p.id).includes(key),
      );
      if (!who.tables.has(key) || !guest) {
        return reply.code(400).send({ error: 'Pick one of the players who played here before.' });
      }
      const session = await space.workspace.table(project, table, { create: false });
      try {
        // Through a tunnel every guest comes from the same address, so asks are told apart
        // by whom they claim: two guests coming back at once both get asked about.
        const outcome = await space.knocks.comeBack(session, guest, `guest:${guest.id}`);
        if (outcome.status === 'denied') {
          return await reply.code(403).send({ error: 'The host did not let you in as them.' });
        }
        if (outcome.status === 'expired') {
          return await reply
            .code(408)
            .send({ error: 'The host did not answer in time. Ask them, then try again.' });
        }
        await space.players.grant(guest.id, who.tables);
        void reply.header(
          'set-cookie',
          cookie(PLAYER_COOKIE, `${guest.id}:${outcome.secret}`, request),
        );
        return { player: outcome.player };
      } catch (err) {
        if (err instanceof KnockError) return reply.code(429).send({ error: err.message });
        throw err;
      }
    },
  );
}

/** A one-time link the host sends a guest, which signs them back in on any address. */
function registerReturnLinks({ app, spaceOf, target, hostOnly, linksFor }: RouteContext): void {
  app.post<{ Params: { id: string }; Body: TableQuery | undefined }>(
    '/api/players/:id/return-link',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, players } = spaceOf(request);
      const { project, table } = target(request, request.body ?? {});
      await workspace.table(project, table, { create: false });
      const token = await players.returnToken(request.params.id, project, table);
      return { links: linksFor(request, `/back/${token}`) };
    },
  );
  app.get<{ Params: { token: string } }>('/back/:token', async (request, reply) => {
    const back = await spaceOf(request).players.useReturnToken(request.params.token);
    // Used once already, or replaced by a newer link: the app says the link has expired.
    if (!back) return reply.redirect('/?invite=expired');
    const query = new URLSearchParams({ project: back.project, table: back.table });
    return reply
      .header('set-cookie', cookie(PLAYER_COOKIE, `${back.player.id}:${back.secret}`, request))
      .redirect(`/?${query.toString()}`);
  });
}

/** The host puts the cards of a guest who left on the table, face down. */
function registerEmptyHand({ app, spaceOf, target, hostOnly }: RouteContext): void {
  app.post<{ Params: { id: string }; Body: TableQuery | undefined }>(
    '/api/players/:id/empty-hand',
    async (request, reply) => {
      if (hostOnly(request, reply)) return;
      const { workspace, players } = spaceOf(request);
      const { project, table } = target(request, request.body ?? {});
      const session = await workspace.table(project, table, { create: false });
      const host = await players.host();
      const player = players.get(request.params.id);
      if (!player) return reply.code(400).send({ error: `No player "${request.params.id}".` });
      try {
        emptyHand(session, host.id, player);
      } catch (err) {
        if (err instanceof CommandError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
      return { ok: true };
    },
  );
}
