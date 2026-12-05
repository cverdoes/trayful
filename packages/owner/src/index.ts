/**
 * Owner mode, as a server extension: for a Trayful on a server somewhere, used by its
 * owner. Whoever signs in with the owner secret is the host, from anywhere, and their
 * agents reach MCP with OAuth.
 */
import type { Extension } from '@trayful/server/public';
import { Owners, type OwnerLookup } from './owners.js';
import { ownerAccess, registerOwnerRoutes } from './routes.js';

export { OwnerError } from './owner.js';
export type { OwnerLookup } from './owners.js';

/**
 * The owner mode extension, for `startServer`'s `extensions`.
 *
 * Give it one secret for a server with one owner. Give it a function for a server of
 * many spaces, each with an owner of its own: the function returns the secret of the
 * space a request is for, or undefined when the request is for no one, which gets no
 * sign-in and no OAuth. Secrets must be at least 32 characters, or an `OwnerError` is
 * thrown, at start for one secret and on the request for a function's. Each secret
 * signs its own tokens, so a token from one space opens no other.
 */
export function ownerMode(owners: string | OwnerLookup): Extension {
  const known = typeof owners === 'string' ? Owners.single(owners) : new Owners(owners);
  return {
    access: (local) => ownerAccess(known, local),
    tokenRoutes: ['/oauth/register', '/oauth/token'],
    register: (app) => registerOwnerRoutes(app, known),
  };
}
