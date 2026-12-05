import type { FastifyRequest } from 'fastify';
import { Owner } from './owner.js';

/**
 * Picks the owner secret that a request is for, or undefined when it is for nobody.
 * A server with one owner answers the same for every request; one that serves many
 * spaces answers by the space the request is for.
 */
export type OwnerLookup = (request: FastifyRequest) => string | undefined;

/**
 * The owners of a server, one `Owner` for each secret in use. An `Owner` signs with a
 * key made from its own secret, and keeps the codes it has issued, so a request for one
 * space can never sign in, or redeem a code, at another. The same secret always gets
 * the same `Owner`, so what one request issued the next finds.
 */
export class Owners {
  private readonly bySecret = new Map<string, Owner>();

  constructor(private readonly lookup: OwnerLookup) {}

  /** Owners of a server with one owner; a secret that is too short throws here, at start. */
  static single(secret: string): Owners {
    const owner = new Owner(secret);
    const owners = new Owners(() => secret);
    owners.bySecret.set(secret, owner);
    return owners;
  }

  /** The owner a request is for, or undefined if it is for no one. */
  of(request: FastifyRequest): Owner | undefined {
    const secret = this.lookup(request);
    if (secret === undefined) return undefined;
    let owner = this.bySecret.get(secret);
    if (!owner) {
      owner = new Owner(secret);
      this.bySecret.set(secret, owner);
    }
    return owner;
  }
}
