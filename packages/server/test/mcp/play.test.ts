import { cp, mkdir, mkdtemp, readdir, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Piece, ServerMessage, Stack } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMcpServer } from '../../src/mcp/server.js';
import type { TableSession } from '../../src/play/session.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const example = examplePath('harvest-moon');
const DECK = 'deck:actions';

interface ToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

describe('MCP play tools', () => {
  let workspace: Workspace;
  let session: TableSession;
  let client: Client;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as ToolResult;
    return { ...result, text: result.content[0]?.text ?? '' };
  };
  const piece = (id: string) => session.engine.state.objects[id] as Piece;

  beforeEach(async () => {
    const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-play-')), 'game');
    await cp(example, dir, { recursive: true, filter: (src) => path.basename(src) !== 'tables' });
    workspace = await Workspace.open(dir, { seed: 3, setup: false, watch: false });
    session = workspace.active;
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await client.callTool({ name: 'join_table', arguments: { name: 'Claude' } });
  });
  afterEach(() => workspace.close());

  it('turns, rolls, sets and locks pieces', async () => {
    await call('rotate', { ids: ['worker.red.1'], steps: 1 });
    expect(piece('worker.red.1').rot).toBe(90);
    const seen: ServerMessage[] = [];
    session.subscribe((m) => seen.push(m));
    expect((await call('roll', { ids: ['d6.1', 'd6.2'] })).isError).toBeFalsy();
    expect(seen.at(-1)).toMatchObject({
      activity: { motion: { kind: 'roll', ids: ['d6.1', 'd6.2'] } },
    });
    await call('set_counter', { id: 'coins', value: 7 });
    expect(piece('coins').value).toBe(7);
    await call('lock', { ids: ['coins'] });
    expect(piece('coins').locked).toBe(true);
    await call('lock', { ids: ['coins'], locked: false });
    expect(piece('coins').locked).toBeUndefined();
    await call('flip', { ids: [DECK] });
    expect((await call('stack', { ids: ['worker.red.1'], onto: 'worker.red.2' })).isError).toBe(
      true,
    );
  });

  it('lays out, draws from and redoes changes to a pile', async () => {
    await call('layout', { id: DECK, layout: 'spread' });
    expect((session.engine.state.objects[DECK] as Stack).layout).toBe('spread');
    const drawn = await call('draw', { from: DECK, count: 2, to: [400, 0], face: 'up' });
    expect(drawn.isError).toBeFalsy();
    await call('undo');
    expect((session.engine.state.objects[DECK] as Stack).items).toHaveLength(10);
    expect(JSON.parse((await call('redo')).text).changed.length).toBeGreaterThan(0);
    expect((await call('redo')).text).toBe('Nothing of yours to redo.');
  });

  it('says when there is nothing to undo, and when a deal cannot be counted', async () => {
    expect((await call('undo')).text).toBe('Nothing of yours to undo.');
    const bad = await call('deal', { from: DECK, to: 'nowhere/spots' });
    expect(bad.isError).toBe(true);
  });

  it('serves a project manifest and the schemas, and refuses unknown types', async () => {
    const id = session.projectId;
    const manifest = await client.readResource({ uri: `trayful://project/${id}/manifest` });
    expect(JSON.parse((manifest.contents[0] as { text: string }).text).types).toContain('coins');
    const schema = await client.readResource({ uri: 'trayful://schema' });
    expect((schema.contents[0] as { text: string }).text).toContain('library');
    await expect(
      client.readResource({ uri: `trayful://project/${id}/types/lantern` }),
    ).rejects.toThrow('No component type "lantern"');
    const type = await client.readResource({ uri: `trayful://project/${id}/types/coins` });
    expect(JSON.parse((type.contents[0] as { text: string }).text)).toMatchObject({
      id: 'coins',
      file: expect.stringContaining('pieces.yaml'),
    });
  });

  it('writes and names assets, removes types and explains a missing render', async () => {
    const asset = await call('add_asset', { path: 'assets/dot.svg', text: '<svg/>' });
    expect(asset.text).toMatch(/Wrote assets\/dot\.svg/);
    const named = await call('add_asset', {
      path: 'assets/dots.svg',
      text: '<svg/>',
      name: 'dots',
      cols: 6,
    });
    expect(named.text).toMatch(/Faces use it as "dots"\./);
    expect(workspace.project(session.projectId).assets.images.dots).toEqual({
      file: 'assets/dots.svg',
      rows: 1,
      cols: 6,
    });
    const fromPath = await call('add_asset', { path: 'assets/x.svg', from: 'assets/art/raid.svg' });
    expect(fromPath).toMatchObject({ isError: true, text: expect.stringMatching(/as base64/) });
    const badName = await call('add_asset', { path: 'assets/x.svg', text: '<svg/>', name: 'X Y' });
    expect(badName).toMatchObject({
      isError: true,
      text: expect.stringMatching(/not a usable name/),
    });
    const used = await call('remove_type', { type: 'coins' });
    expect(used.isError).toBe(true);
    const render = await call('render_component', { type: 'lantern' });
    expect(render.text).toBe('There is no type "lantern" in this project.');
    expect((await call('render_component', { type: 'coins' })).text).toMatch(/No browser/);
  });

  it('copies an image from a folder on this computer it may read', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const dir = workspace.project(session.projectId).dir;
    await createMcpServer(workspace, { files: [dir] }).connect(a);
    const local = new Client({ name: 'local', version: '0' });
    await local.connect(b);
    const result = (await local.callTool({
      name: 'add_asset',
      arguments: { path: 'assets/copy.svg', from: 'assets/art/raid.svg', name: 'copy' },
    })) as ToolResult;
    expect(result.isError).toBeFalsy();
    expect(result.content[0]?.text).toMatch(/Wrote assets\/copy\.svg/);
    expect(workspace.project(session.projectId).assets.images.copy?.file).toBe('assets/copy.svg');
    await local.close();
  });

  it('writes no asset outside the project, by its path or through a link', async () => {
    const dir = workspace.project(session.projectId).dir;
    const outside = path.join(path.dirname(dir), 'elsewhere');
    await mkdir(outside);
    await symlink(outside, path.join(dir, 'assets', 'linked'));
    for (const file of ['../elsewhere/x.svg', path.join(outside, 'x.svg'), 'assets/linked/x.svg']) {
      const result = await call('add_asset', { path: file, text: '<svg/>' });
      expect(result).toMatchObject({
        isError: true,
        text: expect.stringMatching(/outside the project/),
      });
    }
    expect(await readdir(outside)).toEqual([]);
  });

  it('copies no image from outside the folders it may read, and does not name them', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const dir = workspace.project(session.projectId).dir;
    await writeFile(path.join(path.dirname(dir), 'secret.svg'), '<svg/>');
    await createMcpServer(workspace, { files: [dir] }).connect(a);
    const local = new Client({ name: 'local', version: '0' });
    await local.connect(b);
    const result = (await local.callTool({
      name: 'add_asset',
      arguments: { path: 'assets/copy.svg', from: '../secret.svg' },
    })) as ToolResult;
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe(
      '"../secret.svg" is outside the folders Trayful reads images from.',
    );
    await local.close();
  });

  it('renames a type everywhere it is used, and explains a name that is taken', async () => {
    const renamed = await call('rename_type', { type: 'worker', to: 'farmer' });
    expect(renamed.text).toMatch(
      /^Renamed type "worker" to "farmer" in library\/pieces\.yaml, inventory\.yaml, setups\/2-player\.yaml\./,
    );
    expect(piece('farmer.red.1').type).toBe('farmer');
    const taken = await call('rename_type', { type: 'farmer', to: 'd6' });
    expect(taken).toMatchObject({
      isError: true,
      text: expect.stringMatching(/already a component "d6"/),
    });
  });

  it('renames fields and images, and names colours', async () => {
    const field = await call('rename_field', { type: 'action-card', field: 'suit', to: 'family' });
    expect(field.text).toMatch(/^Renamed field "suit" of "action-card" to "family" in /);
    expect(piece('action-card.harvest.1').data).toMatchObject({ family: 'green' });

    const image = await call('rename_image', { image: 'dice', to: 'die-faces' });
    expect(image.text).toMatch(/^Renamed image "dice" to "die-faces" in assets\.yaml, /);
    const unknown = await call('rename_image', { image: 'meeple', to: 'pawn' });
    expect(unknown).toMatchObject({ isError: true, text: 'No image is called "meeple".' });

    expect((await call('set_color', { name: 'sea', color: '#2266aa' })).text).toMatch(
      /^Colour "sea" is now #2266aa\./,
    );
    expect((await call('set_color', { name: 'sea' })).text).toMatch(/^Removed colour "sea"\./);
  });
});
