// Properties of who counts as the host, checked on random requests: any address, any
// `Host` and `Origin`, and any mix of the headers a proxy or tunnel adds. Only a
// request straight from this computer, to a loopback name, through no proxy, is the
// host; a page from another website never is; and nobody can choose the address the
// server counts them by.
import type { FastifyRequest } from 'fastify';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clientAddress,
  isHostRequest,
  isTrustedOrigin,
  localAccess,
} from '../../src/play/access.js';

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
/** An address the host's computer reaches a container from, given to `localAccess`. */
const GATEWAY = '172.17.0.1';
const ELSEWHERE = ['192.168.1.20', '10.0.0.7', '203.0.113.9', '::ffff:198.51.100.4', ''];

const LOCAL_NAMES = ['localhost', '127.0.0.1', '[::1]', 'LOCALHOST'];
const OTHER_NAMES = [
  'evil.example',
  'localhost.evil.example',
  '127.0.0.1.nip.io',
  'trayful.example',
  'localhost@evil.example',
  '0.0.0.0',
  '',
];
/** Headers a proxy or tunnel adds, any of which marks a request as coming from elsewhere. */
const PROXY_HEADERS = ['x-forwarded-for', 'forwarded', 'cf-connecting-ip', 'x-real-ip'];

const portArb = fc.constantFrom('', ':5000', ':80', ':5173');
const nameArb = fc.constantFrom(...LOCAL_NAMES, ...OTHER_NAMES);
const hostArb = fc.option(
  fc.tuple(nameArb, portArb).map(([n, p]) => n + p),
  { nil: undefined },
);
const originArb = fc.option(
  fc.oneof(
    fc
      .tuple(fc.constantFrom('http', 'https'), nameArb, portArb)
      .map(([s, n, p]) => `${s}://${n}${p}`),
    fc.constantFrom('null', 'not a url', 'file://'),
  ),
  { nil: undefined },
);
/** Any of the proxy headers, and `x-forwarded-host`, each with any value, even an empty one. */
const proxyArb = fc.dictionary(
  fc.constantFrom(...PROXY_HEADERS, 'x-forwarded-host'),
  fc.oneof(fc.constant(''), fc.ipV4(), fc.domain(), fc.constant('127.0.0.1, 203.0.113.9')),
);

interface Shape {
  address: string;
  host: string | undefined;
  origin: string | undefined;
  proxy: Record<string, string>;
}

const requestArb: fc.Arbitrary<Shape> = fc.record({
  address: fc.constantFrom(...LOOPBACK, GATEWAY, ...ELSEWHERE),
  host: hostArb,
  origin: originArb,
  proxy: proxyArb,
});

const access = localAccess([GATEWAY]);

/** A request as Fastify gives it, with only what the access checks read. */
function request({ address, host, origin, proxy }: Shape): FastifyRequest {
  const headers = {
    ...proxy,
    ...(host === undefined ? {} : { host }),
    ...(origin === undefined ? {} : { origin }),
  };
  return {
    headers,
    socket: { remoteAddress: address },
    server: { access },
  } as unknown as FastifyRequest;
}

const fromHere = (address: string) => [...LOOPBACK, GATEWAY].includes(address);
const proxied = (shape: Shape) => PROXY_HEADERS.some((h) => h in shape.proxy);
/** The name a `Host` header is for, as a browser would have put it there. */
function hostName(host: string | undefined): string | undefined {
  if (host === undefined) return 'localhost';
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return undefined;
  }
}
const toLoopbackName = (shape: Shape) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(hostName(shape.host) ?? '');

describe('who counts as the host', () => {
  it('is only a request from this computer, to a loopback name, through no proxy', async () => {
    await fc.assert(
      fc.property(requestArb, (shape) => {
        const host = access.fromHostComputer(request(shape));
        expect(host).toBe(fromHere(shape.address) && toLoopbackName(shape) && !proxied(shape));
      }),
      { numRuns: 2000 },
    );
  });

  it('never includes a page from another website, or another port on this computer', async () => {
    await fc.assert(
      fc.property(requestArb, (shape) => {
        fc.pre(shape.origin !== undefined);
        let sameOrigin = false;
        try {
          const origin = new URL(shape.origin);
          sameOrigin =
            toLoopbackName({ ...shape, host: origin.host }) && origin.host === shape.host;
        } catch {
          // Not an address at all: no page of this server's.
        }
        if (!sameOrigin) expect(isHostRequest(request(shape))).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });

  it('counts a guest by an address they cannot choose', async () => {
    await fc.assert(
      fc.property(requestArb, (shape) => {
        const address = clientAddress(request(shape));
        const socket = shape.address.replace(/^::ffff:/, '');
        if (!['127.0.0.1', '::1'].includes(socket)) expect(address).toBe(socket);
        else {
          // Through a tunnel on this computer: the last address the tunnel added, never one before it.
          const forwarded = shape.proxy['x-forwarded-for'];
          const last = forwarded?.split(',').at(-1)!.trim();
          expect(address).toBe(last === undefined || last === '' ? socket : last);
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('trusts a page from another website only when it is the address the guest used', async () => {
    await fc.assert(
      fc.property(requestArb, fc.array(fc.webUrl(), { maxLength: 2 }), (shape, shared) => {
        fc.pre(shape.origin !== undefined);
        const trusted = isTrustedOrigin(request(shape), shared);
        let host: string | undefined;
        try {
          host = new URL(shape.origin).host;
        } catch {
          host = undefined;
        }
        const known = [
          shape.host,
          shape.proxy['x-forwarded-host'],
          ...shared.map((s) => new URL(s).host),
        ];
        if (host === undefined || !known.includes(host)) expect(trusted).toBe(false);
      }),
      { numRuns: 2000 },
    );
  });
});
