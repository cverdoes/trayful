import type { ClientMessage, ServerMessage } from '@trayful/core';
import { allowed, isHostRequest, isTrustedOrigin } from '../play/access.js';
import { EngineLink, isEngineMessage } from '../play/engines.js';
import { errorText } from '../play/errors.js';
import { frameSize, frameText } from './frames.js';
import { NOT_INVITED, type RouteContext, type TableQuery } from './context.js';

/**
 * The most a guest, spectator or engine may send in one message, in bytes: far more
 * than any move or prompt needs. Only the host sends big messages, the pictures an
 * agent asks for, up to the socket's own limit (`SOCKET_LIMITS`).
 */
const GUEST_MESSAGE_BYTES = 256 * 1024;

/** The socket's limits: the largest message anyone may send, a picture of the table. */
export const SOCKET_LIMITS = { maxPayload: 16 * 1024 * 1024 };

/** The live connection a browser plays a table over, and an engine runs the game over. */
export function registerSocket({ app, spaceOf, target, sessionFor, identify }: RouteContext): void {
  app.get<{ Querystring: TableQuery }>('/ws', { websocket: true }, (socket, request) => {
    const { workspace, shareBases, connections } = spaceOf(request);
    // Only Trayful pages may drive the table; this stops other websites open in the
    // browser from connecting to the server.
    if (!isTrustedOrigin(request, shareBases)) {
      socket.close(1008, 'Origin not allowed');
      return;
    }
    const send = (message: ServerMessage) => socket.send(JSON.stringify(message));
    const { project, table } = target(request, request.query);
    identify(request)
      .then(async ({ who, player }) => {
        // The guards turn others away before the socket opens; this keeps it so should a
        // route ever reach here without them.
        if (!allowed(who, project, table)) {
          socket.close(1008, NOT_INVITED);
          return;
        }
        const session = await sessionFor(request, request.query);
        const viewer = player?.id;
        send(session.stateMessage(viewer));
        const problems = workspace.entry(session.projectId).problems;
        if (problems.length) send({ type: 'problems', problems });
        // The browser starts with none, so only a playtest running needs a message.
        if (session.playtests.current) send(session.playtests.message);
        if (session.looking.any) send(session.looking.lookersMessage);
        const unsubscribe = session.subscribe(send, viewer);
        const engine = new EngineLink(session, player, send);
        const forget = viewer ? connections.add(viewer, socket) : undefined;
        const host = isHostRequest(request);
        // The browser starts with no prompts, so an empty list needs no message.
        if (session.prompts.waitingFor(viewer).length) send(session.promptsMessage(viewer));
        socket.on('message', (data) => {
          if (!host && frameSize(data) > GUEST_MESSAGE_BYTES) {
            socket.close(1009, 'Message too big');
            return;
          }
          let message: ClientMessage | null;
          try {
            message = JSON.parse(frameText(data)) as ClientMessage | null;
          } catch {
            send({ type: 'error', message: 'Messages must be JSON.' });
            return;
          }
          // Watching needs only an invite; playing needs a name.
          if (!viewer) {
            send({ type: 'error', message: 'Join the table to play.' });
            return;
          }
          const error = isEngineMessage(message)
            ? engine.handle(message)
            : session.handle(message, viewer);
          if (error) send(error);
        });
        socket.on('close', () => {
          unsubscribe();
          engine.close();
          forget?.();
        });
      })
      .catch((err: unknown) => {
        send({ type: 'error', message: errorText(err) });
        socket.close(1008, 'No such table');
      });
  });
}
