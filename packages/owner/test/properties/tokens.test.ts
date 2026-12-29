import { createHash } from 'node:crypto';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Owner, type OAuthClient } from '../../src/owner.js';

/**
 * Whatever is done to a credential this server handed out, only the credential itself
 * still works, only for what it was made for, and only until it runs out.
 */

const RUNS = { numRuns: 500 };
const MINUTE = 60_000;
const VERIFIER = 'a-verifier-only-the-client-knows-1234567890';
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

const secretArb = fc.string({ minLength: Owner.MIN_SECRET_LENGTH, maxLength: 64 });
const clientArb: fc.Arbitrary<OAuthClient> = fc.record({
  name: fc.string({ maxLength: 40 }),
  redirectUris: fc.array(fc.webUrl(), { minLength: 1, maxLength: 3 }),
});

/** An owner whose clock the test sets, in minutes. */
function ownerAt(secret: string): { owner: Owner; at: (minutes: number) => void } {
  let now = 0;
  return { owner: new Owner(secret, () => now), at: (minutes) => (now = minutes * MINUTE) };
}

/** Every credential an owner hands out, with what each is for. */
function credentials(owner: Owner, client: OAuthClient) {
  const clientId = owner.registerClient(client);
  const redirectUri = client.redirectUris[0] ?? '';
  const code = owner.issueCode({ clientId, redirectUri, challenge: CHALLENGE });
  const tokens = owner.redeemCode(code, { clientId, redirectUri, verifier: VERIFIER });
  if (!tokens) throw new Error('A fresh code should trade for tokens');
  return {
    clientId,
    web: owner.webToken(),
    access: tokens.access_token,
    refresh: tokens.refresh_token,
  };
}

/** One small change to a string: a character replaced, put in or taken out, or a part added. */
const editArb = fc.oneof(
  fc.record({
    kind: fc.constant('replace' as const),
    at: fc.nat(),
    text: fc.string({ minLength: 1, maxLength: 1 }),
  }),
  fc.record({
    kind: fc.constant('insert' as const),
    at: fc.nat(),
    text: fc.string({ minLength: 1, maxLength: 3 }),
  }),
  fc.record({ kind: fc.constant('delete' as const), at: fc.nat(), text: fc.constant('') }),
  fc.record({
    kind: fc.constant('append' as const),
    at: fc.constant(0),
    text: fc.string({ maxLength: 8 }),
  }),
);

type Edit = typeof editArb extends fc.Arbitrary<infer T> ? T : never;

function edited(credential: string, edit: Edit): string {
  const at = edit.at % (credential.length + 1);
  switch (edit.kind) {
    case 'replace':
      return credential.slice(0, at) + edit.text + credential.slice(at + 1);
    case 'insert':
      return credential.slice(0, at) + edit.text + credential.slice(at);
    case 'delete':
      return credential.slice(0, at) + credential.slice(at + 1);
    case 'append':
      return `${credential}.${edit.text}`;
  }
}

describe('owner credentials', () => {
  it('work only for what they were made for', async () => {
    await fc.assert(
      fc.property(secretArb, clientArb, (secret, client) => {
        const { owner } = ownerAt(secret);
        const { clientId, web, access, refresh } = credentials(owner, client);
        expect(owner.accepts(web, 'web')).toBe(true);
        expect(owner.accepts(web, 'access')).toBe(false);
        expect(owner.accepts(access, 'access')).toBe(true);
        expect(owner.accepts(access, 'web')).toBe(false);
        expect(owner.accepts(refresh, 'access')).toBe(false);
        expect(owner.accepts(refresh, 'web')).toBe(false);
        expect(owner.client(clientId)).toEqual(client);
        expect(owner.refresh(access, clientId)).toBeUndefined();
        expect(owner.refresh(web, clientId)).toBeUndefined();
        expect(owner.refresh(refresh, clientId)).toBeDefined();
      }),
      RUNS,
    );
  });

  it('stop working when anything in them changes', async () => {
    await fc.assert(
      fc.property(secretArb, clientArb, editArb, (secret, client, edit) => {
        const { owner } = ownerAt(secret);
        const { clientId, web, access, refresh } = credentials(owner, client);
        const changed = {
          web: edited(web, edit),
          access: edited(access, edit),
          refresh: edited(refresh, edit),
          clientId: edited(clientId, edit),
        };
        if (changed.web !== web) expect(owner.accepts(changed.web, 'web')).toBe(false);
        if (changed.access !== access) expect(owner.accepts(changed.access, 'access')).toBe(false);
        if (changed.refresh !== refresh) {
          expect(owner.refresh(changed.refresh, clientId)).toBeUndefined();
        }
        if (changed.clientId !== clientId) {
          expect(owner.client(changed.clientId)).toBeUndefined();
          expect(owner.refresh(refresh, changed.clientId)).toBeUndefined();
        }
      }),
      RUNS,
    );
  });

  it('mean nothing to a server with another secret', async () => {
    await fc.assert(
      fc.property(secretArb, secretArb, clientArb, (secret, other, client) => {
        fc.pre(secret !== other);
        const { clientId, web, access, refresh } = credentials(ownerAt(secret).owner, client);
        const stranger = ownerAt(other).owner;
        expect(stranger.accepts(web, 'web')).toBe(false);
        expect(stranger.accepts(access, 'access')).toBe(false);
        expect(stranger.client(clientId)).toBeUndefined();
        expect(stranger.refresh(refresh, stranger.registerClient(client))).toBeUndefined();
      }),
      RUNS,
    );
  });

  it('run out when their time is up, and not before', async () => {
    await fc.assert(
      fc.property(
        secretArb,
        clientArb,
        fc.nat({ max: 400 * 24 * 60 }),
        (secret, client, minutes) => {
          const { owner, at } = ownerAt(secret);
          const { clientId, web, access, refresh } = credentials(owner, client);
          at(minutes);
          expect(owner.accepts(web, 'web')).toBe(minutes <= 365 * 24 * 60);
          expect(owner.accepts(access, 'access')).toBe(minutes <= 60);
          expect(owner.refresh(refresh, clientId) !== undefined).toBe(minutes <= 30 * 24 * 60);
        },
      ),
      RUNS,
    );
  });

  it('trade a code for tokens once, and only with everything right', async () => {
    await fc.assert(
      fc.property(
        secretArb,
        clientArb,
        fc.record({ verifier: fc.boolean(), client: fc.boolean(), redirect: fc.boolean() }),
        fc.nat({ max: 3 }),
        (secret, client, right, minutes) => {
          const { owner, at } = ownerAt(secret);
          const clientId = owner.registerClient(client);
          const redirectUri = client.redirectUris[0] ?? '';
          const code = owner.issueCode({ clientId, redirectUri, challenge: CHALLENGE });
          at(minutes);
          const request = {
            clientId: right.client
              ? clientId
              : owner.registerClient({ ...client, name: `${client.name}!` }),
            redirectUri: right.redirect ? redirectUri : `${redirectUri}/elsewhere`,
            verifier: right.verifier ? VERIFIER : `${VERIFIER}x`,
          };
          const allRight = right.verifier && right.client && right.redirect && minutes <= 1;
          expect(owner.redeemCode(code, request) !== undefined).toBe(allRight);
          expect(
            owner.redeemCode(code, { clientId, redirectUri, verifier: VERIFIER }),
          ).toBeUndefined();
        },
      ),
      RUNS,
    );
  });
});
