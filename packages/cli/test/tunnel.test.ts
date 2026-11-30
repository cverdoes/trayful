import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fakeCloudflared } from './helpers.js';
import { startTunnel } from '../src/tunnel.js';

describe.skipIf(process.platform === 'win32')('startTunnel', () => {
  it('reads the quick tunnel address from cloudflared', async () => {
    const command = await fakeCloudflared(`
      if (process.argv.slice(2).join(' ') !== 'tunnel --url http://127.0.0.1:4317 --no-autoupdate') process.exit(3);
      console.error('INF Requesting new quick Tunnel on trycloudflare.com...');
      console.error('INF |  https://api.trycloudflare.com is not it');
      setTimeout(() => console.error('INF |  https://brave-little-moon.trycloudflare.com  |'), 50);
      setInterval(() => {}, 1000);
    `);
    const tunnel = await startTunnel('quick', 4317, { command });
    expect(tunnel.url).toBe('https://brave-little-moon.trycloudflare.com');
    tunnel.close();
  });

  it('explains a missing cloudflared and one that stops early', async () => {
    await expect(
      startTunnel('quick', 4317, { command: '/nonexistent/cloudflared' }),
    ).rejects.toThrow(/needs cloudflared/);
    const command = await fakeCloudflared(
      `console.error('ERR failed to connect'); process.exit(1);`,
    );
    await expect(startTunnel('quick', 4317, { command })).rejects.toThrow(
      /stopped \(exit code 1\)[\s\S]*failed to connect/,
    );
  });

  it('opens Tailscale Funnel, says how to allow it, and turns it off again', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'trayful-funnel-'));
    const off = path.join(dir, 'off');
    const command = await fakeCloudflared(`
      const args = process.argv.slice(2).join(' ');
      if (args === 'funnel --bg 4317') {
        console.log('Funnel is not enabled. To enable, visit: https://login.tailscale.com/f/funnel?node=abc');
        setTimeout(() => process.exit(0), 50);
      } else if (args === 'status --json') {
        console.log(JSON.stringify({ Self: { DNSName: 'studio.tail1234.ts.net.' } }));
      } else if (args === 'funnel --bg 4317 off') {
        require('node:fs').writeFileSync(${JSON.stringify(off)}, 'off');
      } else process.exit(3);
    `);
    const said: string[] = [];
    const tunnel = await startTunnel('tailscale', 4317, { command, say: (s) => said.push(s) });
    expect(tunnel.url).toBe('https://studio.tail1234.ts.net');
    expect(said).toEqual([
      'Tailscale asks you to allow Funnel first: open https://login.tailscale.com/f/funnel?node=abc',
    ]);
    tunnel.close();
    expect(await readFile(off, 'utf8')).toBe('off');
  });

  it('explains a missing Tailscale and one that is not signed in', async () => {
    await expect(
      startTunnel('tailscale', 4317, { command: '/nonexistent/tailscale' }),
    ).rejects.toThrow(/needs Tailscale/);
    const command = await fakeCloudflared(`if (process.argv[2] === 'status') console.log('{}');`);
    await expect(startTunnel('tailscale', 4317, { command })).rejects.toThrow(/Is it signed in/);
  });

  it('runs a named Cloudflare tunnel with the token from the environment', async () => {
    const command = await fakeCloudflared(`
      if (process.argv.slice(2).join(' ') !== 'tunnel --no-autoupdate run') process.exit(3);
      if (process.env.TUNNEL_TOKEN !== 'secret-token') process.exit(4);
      console.error('INF Registered tunnel connection connIndex=0');
      setInterval(() => {}, 1000);
    `);
    const publicUrl = 'https://play.example.com';
    await expect(startTunnel('cloudflare', 4317, { command, publicUrl })).rejects.toThrow(
      /TRAYFUL_TUNNEL_TOKEN/,
    );
    vi.stubEnv('TRAYFUL_TUNNEL_TOKEN', 'secret-token');
    const tunnel = await startTunnel('cloudflare', 4317, { command, publicUrl });
    expect(tunnel.url).toBe(publicUrl);
    tunnel.close();
    vi.unstubAllEnvs();
  });
});
