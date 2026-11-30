import { spawn, spawnSync, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';

export interface Tunnel {
  /** The public https address, such as `https://some-words.trycloudflare.com`. */
  url: string;
  close(): void;
}

export class TunnelError extends Error {}

/**
 * The tunnels Trayful can open. A Cloudflare quick tunnel needs no account but gets a
 * new address every start; Tailscale Funnel keeps one address per computer; a named
 * Cloudflare tunnel answers at a name on the designer's own domain.
 */
export const TUNNEL_KINDS = ['quick', 'tailscale', 'cloudflare'] as const;
export type TunnelKind = (typeof TUNNEL_KINDS)[number];

export interface TunnelOptions {
  /** The address a named tunnel answers at, from `--public-url`. */
  publicUrl?: string;
  /** Says something the person must act on while the tunnel opens, such as a sign-in link. */
  say?: (line: string) => void;
  /** The program to run instead of `cloudflared` or `tailscale`, for tests. */
  command?: string;
  timeoutMs?: number;
}

const QUICK_TUNNEL = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;
/** What cloudflared logs once a named tunnel reaches Cloudflare. */
const NAMED_TUNNEL_UP = 'Registered tunnel connection';
/** A link Tailscale prints when Funnel must first be allowed for the tailnet. */
const TAILSCALE_LINK = /https:\/\/login\.tailscale\.com\/\S+/;

const CLOUDFLARED_DOWNLOAD =
  'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/';

/** Opens a tunnel of one kind to a local port, so people elsewhere can reach the table. */
export function startTunnel(
  kind: TunnelKind,
  port: number,
  options: TunnelOptions = {},
): Promise<Tunnel> {
  if (kind === 'tailscale') return startFunnel(port, options);
  if (kind === 'cloudflare') return startNamedTunnel(port, options);
  return startQuickTunnel(port, options);
}

/**
 * A Cloudflare quick tunnel: no account needed, a new `*.trycloudflare.com` address
 * every start. Needs `cloudflared`; `TRAYFUL_CLOUDFLARED` names another program to run.
 */
function startQuickTunnel(
  port: number,
  { command = cloudflared(), timeoutMs = 30_000 }: TunnelOptions,
): Promise<Tunnel> {
  const child = spawn(command, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return waitForTunnel(child, timeoutMs, (output) => QUICK_TUNNEL.exec(output)?.[0], {
    missing: `--tunnel needs cloudflared, which is not installed. Get it from ${CLOUDFLARED_DOWNLOAD} (no account needed), or use --share on a local network.`,
    name: 'cloudflared',
  });
}

/**
 * A named Cloudflare tunnel set up in the Cloudflare dashboard, which sends a name on
 * the designer's domain to this computer. Its token comes from `TRAYFUL_TUNNEL_TOKEN`
 * and is handed to cloudflared in its environment, where other users cannot read it.
 */
function startNamedTunnel(
  _port: number,
  { publicUrl, command = cloudflared(), timeoutMs = 30_000 }: TunnelOptions,
): Promise<Tunnel> {
  const token = process.env.TRAYFUL_TUNNEL_TOKEN;
  if (!token || !publicUrl) {
    return Promise.reject(
      new TunnelError(
        '--tunnel cloudflare needs the tunnel token in TRAYFUL_TUNNEL_TOKEN and its address in --public-url. ' +
          'See docs/howto/play-with-others.md for setting up a named tunnel.',
      ),
    );
  }
  const child = spawn(command, ['tunnel', '--no-autoupdate', 'run'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, TUNNEL_TOKEN: token },
  });
  return waitForTunnel(
    child,
    timeoutMs,
    (output) => (output.includes(NAMED_TUNNEL_UP) ? publicUrl : undefined),
    {
      missing: `--tunnel cloudflare needs cloudflared, which is not installed. Get it from ${CLOUDFLARED_DOWNLOAD}.`,
      name: 'cloudflared',
    },
  );
}

/**
 * Tailscale Funnel: serves the port at `https://<computer>.<tailnet>.ts.net`, the same
 * address every time. `tailscale funnel --bg` sets it up and returns; closing turns it
 * off again. `TRAYFUL_TAILSCALE` names another program to run instead of `tailscale`.
 */
async function startFunnel(
  port: number,
  {
    say,
    command = process.env.TRAYFUL_TAILSCALE ?? 'tailscale',
    timeoutMs = 120_000,
  }: TunnelOptions,
): Promise<Tunnel> {
  const funnel = ['funnel', '--bg', String(port)];
  const missing =
    '--tunnel tailscale needs Tailscale, which is not installed. Get it from https://tailscale.com/download and sign in.';
  let told = false;
  const watch = (output: string) => {
    // The first time, Tailscale asks to allow Funnel in the browser and waits.
    const link = TAILSCALE_LINK.exec(output)?.[0];
    if (link && !told) {
      told = true;
      say?.(`Tailscale asks you to allow Funnel first: open ${link}`);
    }
  };
  await runToEnd(command, funnel, { timeoutMs, missing, watch });
  const status = await runToEnd(command, ['status', '--json'], { timeoutMs: 10_000, missing });
  return {
    url: funnelAddress(status),
    close: () => {
      spawnSync(command, [...funnel, 'off'], { stdio: 'ignore' });
    },
  };
}

/** This computer's Funnel address, from its name in `tailscale status --json`. */
function funnelAddress(status: string): string {
  try {
    const name = (JSON.parse(status) as { Self?: { DNSName?: string } }).Self?.DNSName;
    if (name) return `https://${name.replace(/\.$/, '')}`;
  } catch {
    // Not JSON: told below, the same as no name.
  }
  throw new TunnelError('Tailscale did not say this computer’s name. Is it signed in?');
}

/**
 * Runs a program that does its work and exits, and returns what it printed. Fails
 * when it is missing, exits with an error, or takes too long.
 */
function runToEnd(
  command: string,
  args: string[],
  {
    timeoutMs,
    missing,
    watch,
  }: { timeoutMs: number; missing: string; watch?: (output: string) => void },
): Promise<string> {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const name = `${command} ${args[0]}`;
  return new Promise((resolve, reject) => {
    let output = '';
    const fail = (message: string) => {
      clearTimeout(timer);
      if (child.exitCode === null) child.kill();
      reject(new TunnelError(message));
    };
    const timer = setTimeout(
      () => fail(`${name} took too long.\n${output.slice(-1000)}`),
      timeoutMs,
    );
    const read = (data: Buffer) => {
      output += String(data);
      watch?.(output);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('error', (err: NodeJS.ErrnoException) =>
      fail(err.code === 'ENOENT' ? missing : `Could not start ${name}: ${err.message}`),
    );
    child.once('close', (code) => {
      if (code !== 0) return fail(`${name} stopped (exit code ${code}).\n${output.slice(-1000)}`);
      clearTimeout(timer);
      resolve(output);
    });
  });
}

function cloudflared(): string {
  return process.env.TRAYFUL_CLOUDFLARED ?? 'cloudflared';
}

interface WaitText {
  /** What to say when the program is not installed. */
  missing: string;
  /** The program's name in messages. */
  name: string;
}

/**
 * Waits until a tunnel program's output shows the tunnel is open: `found` returns its
 * address. Fails when the program is missing, stops, or takes too long.
 */
function waitForTunnel(
  child: ChildProcessByStdio<null, Readable, Readable>,
  timeoutMs: number,
  found: (output: string) => string | undefined,
  text: WaitText,
): Promise<Tunnel> {
  const close = () => {
    if (child.exitCode === null) child.kill();
  };
  return new Promise<Tunnel>((resolve, reject) => {
    let output = '';
    const fail = (message: string) => {
      clearTimeout(timer);
      close();
      reject(new TunnelError(message));
    };
    const timer = setTimeout(
      () => fail(`${text.name} did not open the tunnel in time.\n${output.slice(-1000)}`),
      timeoutMs,
    );
    const read = (data: Buffer) => {
      output += String(data);
      const url = found(output);
      if (url) {
        clearTimeout(timer);
        child.stdout.off('data', read);
        child.stderr.off('data', read);
        // Keep draining its log so the pipes never fill up and block it.
        child.stdout.resume();
        child.stderr.resume();
        resolve({ url, close });
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('error', (err: NodeJS.ErrnoException) =>
      fail(err.code === 'ENOENT' ? text.missing : `Could not start ${text.name}: ${err.message}`),
    );
    child.once('exit', (code) =>
      fail(`${text.name} stopped (exit code ${code}).\n${output.slice(-1000)}`),
    );
  });
}
