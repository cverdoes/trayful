import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { ServerMessage, Stack } from '@trayful/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createMcpServer } from '../../src/mcp/server.js';
import { startServer, type RunningServer } from '../../src/server.js';
import type { TableSession } from '../../src/play/session.js';
import { Workspace } from '../../src/projects/workspace.js';
import { frameText } from '../../src/routes/frames.js';
import { examplePath } from '../paths.js';

const example = examplePath('harvest-moon');
const DECK = 'deck:actions';

async function scratchProject(): Promise<string> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-mcp-')), 'game');
  await cp(example, dir, { recursive: true, filter: (src) => path.basename(src) !== 'tables' });
  return dir;
}

interface ToolResult {
  content: { type: string; text?: string; data?: string }[];
  isError?: boolean;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as ToolResult;
  return { ...result, text: result.content[0]?.text ?? '' };
}

describe('MCP tools', () => {
  let workspace: Workspace;
  let session: TableSession;
  let client: Client;

  beforeEach(async () => {
    workspace = await Workspace.open(await scratchProject(), { seed: 3, watch: false });
    session = workspace.active;
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await client.callTool({ name: 'join_table', arguments: { name: 'Claude' } });
  });
  afterEach(() => workspace.close());

  it('lists the play, query and history tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'add_asset',
        'add_note',
        'add_surface',
        'join_table',
        'cancel_prompt',
        'create_project',
        'deal',
        'create_setup',
        'preview_setup',
        'pull_sheet',
        'set_default_setup',
        'delete_setup',
        'rename_setup',
        'write_setup',
        'read_setup',
        'list_setups',
        'write_rules',
        'delete_rules',
        'delete_table',
        'describe_table',
        'draw',
        'duplicate_table',
        'edit_surface',
        'end_playtest',
        'end_turn',
        'erase',
        'flip',
        'get_history',
        'layout',
        'list_playtests',
        'list_projects',
        'list_prompts',
        'lock',
        'mark',
        'migrate_project',
        'move',
        'open_table',
        'prompt',
        'query_objects',
        'read_playtest',
        'read_rules',
        'redo',
        'remove_surface',
        'remove_type',
        'rename_table',
        'rename_field',
        'rename_image',
        'rename_type',
        'render_component',
        'reset_table',
        'roll',
        'rotate',
        'save_setup',
        'set_color',
        'set_counter',
        'set_inventory',
        'set_player_colors',
        'set_turn',
        'shuffle',
        'sit',
        'snapshot',
        'start_playtest',
        'stack',
        'take',
        'undo',
        'upsert_type',
        'validate_project',
        'wait_for_events',
      ].sort(),
    );
  });

  it('asks an agent who it is before it plays, and leaves people their names', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(workspace).connect(a);
    const stranger = new Client({ name: 'test', version: '0' });
    await stranger.connect(b);
    const before = session.engine.state;
    const refused = await call(stranger, 'draw', { from: DECK, to: [0, 300] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('join_table');
    const waiting = await call(stranger, 'wait_for_events', { until: 'my-turn', seconds: 0 });
    expect(waiting).toMatchObject({ isError: true });
    expect(waiting.text).toContain('join_table');
    expect(session.engine.state).toBe(before);
    // It reads the table before it joins, but sees no hand as its own.
    expect((await call(stranger, 'describe_table')).text).not.toContain('Your hand');

    const host = await workspace.players.host();
    const taken = await call(stranger, 'join_table', { name: host.name.toUpperCase() });
    expect(taken.isError).toBe(true);
    expect(taken.text).toContain('is a person here');
    const joined = await call(stranger, 'join_table', { name: 'Gemini' });
    expect(joined.text).toContain('player `gemini`');
    expect(workspace.players.get('gemini')).toMatchObject({ kind: 'agent', role: 'agent' });
    await call(stranger, 'draw', { from: DECK, to: 'hand:gemini' });
    expect(session.engine.canUndoFor('gemini')).toBe(true);
    expect(session.engine.canUndoFor('claude')).toBe(false);
    await stranger.close();
  });

  it('describes the table without peeking at face-down cards', async () => {
    const r = await call(client, 'describe_table');
    expect(r.text).toContain('deck:actions: 5 × Action card');
    expect(r.text).toContain('top face down');
    expect(r.text).not.toContain('bottom to top');
    expect((await call(client, 'describe_table', { reveal: true })).text).toContain(
      'bottom to top',
    );
  });

  it('deals a round, shows it to watchers, and undoes only its own changes', async () => {
    const seen: ServerMessage[] = [];
    session.subscribe((m) => seen.push(m));
    await call(client, 'shuffle', { id: DECK });
    const r = await call(client, 'deal', {
      from: DECK,
      to: [
        [0, 200],
        [100, 200],
      ],
      count: 2,
      face: 'up',
    });
    expect(r.isError).toBeFalsy();
    const { changed } = JSON.parse(r.text) as {
      changed: { id: string; count?: number; top: { data?: object } }[];
    };
    expect(changed.filter((c) => c.count === 2)).toHaveLength(2);
    expect(changed.find((c) => c.count === 2)!.top.data).toBeDefined();
    expect(seen.at(-1)).toMatchObject({
      type: 'state',
      activity: { by: 'agent', text: 'dealt 4 cards' },
    });

    // A person cannot undo the agent's deal; the agent can.
    const dealt = session.engine.state;
    session.handle({ type: 'undo' }, 'root');
    expect(session.engine.state).toBe(dealt);
    expect((await call(client, 'undo')).isError).toBeFalsy();
    expect((session.engine.state.objects[DECK] as Stack).items).toHaveLength(5);
    expect((await call(client, 'get_history')).text).toContain('shuffle');
  });

  it("plays from its own hand and never sees other players' hands", async () => {
    expect((await call(client, 'draw', { from: DECK, to: 'hand:bob' })).text).toMatch(
      /no player "bob"/,
    );
    await workspace.players.join('Bob', 'guest');
    const r = await call(client, 'deal', { from: DECK, to: ['hand:claude', 'hand:bob'], count: 2 });
    expect(r.isError).toBeFalsy();
    const described = (await call(client, 'describe_table', { reveal: true })).text;
    expect(described).toContain('Your hand (hand:claude; only you see these):');
    expect(described).toContain("Other players' hands");
    expect(described).toContain('bob 2');
    const bobs = Object.values(session.engine.state.objects).filter(
      (o) => o.kind === 'piece' && o.hand === 'bob',
    );
    for (const card of bobs) expect(described).not.toContain(card.id);

    const mine = JSON.parse(
      (await call(client, 'query_objects', { inside: 'hand:claude' })).text,
    ) as { id: string; top: { data?: object } }[];
    expect(mine).toHaveLength(2);
    expect(mine[0]!.top.data).toBeDefined();
    expect((await call(client, 'query_objects', { inside: 'hand:bob' })).isError).toBe(true);
    const grab = await call(client, 'move', { ids: [bobs[0]!.id], to: [0, 0] });
    expect(grab).toMatchObject({ isError: true, text: expect.stringContaining('another player') });

    const play = await call(client, 'move', { ids: [mine[0]!.id], to: [50, 300] });
    expect(play.isError).toBeFalsy();
    expect(session.engine.state.objects[mine[0]!.id]).toMatchObject({ pos: [50, 300], face: 'up' });
    const history = (await call(client, 'get_history')).text;
    for (const card of bobs) expect(history).not.toContain(card.id);
    const state = await client.readResource({
      uri: `trayful://project/${session.projectId}/tables/table-1/state`,
    });
    const text = (state.contents[0] as { text: string }).text;
    for (const card of bobs) expect(text).not.toContain(`"${card.id}"`);
  });

  it('places workers on snap spots, deals into a target and takes a card from a pile', async () => {
    const moved = await call(client, 'move', { ids: ['worker.red.1'], to: 'main-board/fields/3' });
    expect(moved.isError).toBeFalsy();
    expect(session.engine.state.objects['worker.red.1']!.snap).toBe('main-board/fields/3');
    expect((await call(client, 'describe_table')).text).toContain('taken 3: worker.red.1');

    const wrong = await call(client, 'move', { ids: ['worker.red.2'], to: 'main-board/market/0' });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain('only accepts action-card');

    const laid = await call(client, 'layout', { id: DECK, layout: 'spread' });
    expect(laid.isError).toBeFalsy();
    const card = (session.engine.state.objects[DECK] as Stack).items[1]!;
    const taken = await call(client, 'take', { id: card, to: [0, 300], face: 'up' });
    expect(taken.isError).toBeFalsy();
    expect((session.engine.state.objects[DECK] as Stack).items).not.toContain(card);
  });

  it('starts a new table from a named setup, or straight out of the box', async () => {
    await call(client, 'reset_table', { setup: false });
    expect((session.engine.state.objects[DECK] as Stack).items).toHaveLength(10);
    await call(client, 'reset_table', { setup: '2-player' });
    expect((session.engine.state.objects[DECK] as Stack).items).toHaveLength(5);
    const bad = await call(client, 'reset_table', { setup: 'solo' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('Unknown setup "solo"');
  });

  it('reports bad moves as tool errors and changes nothing', async () => {
    const before = session.engine.state;
    const r = await call(client, 'roll', { ids: ['d6.1', 'coins'] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"coins" cannot be rolled.');
    expect(session.engine.state).toBe(before);
  });

  it('serves table state, project and component types as resources', async () => {
    const { resources } = await client.listResources();
    const uris = resources.map((r) => r.uri);
    const id = path.basename(session.project.dir);
    expect(uris).toContain(`trayful://project/${id}/tables/table-1/state`);
    expect(uris).toContain('trayful://docs');
    expect(uris).toContain(
      `trayful://project/${path.basename(session.project.dir)}/types/action-card`,
    );
    const state = await client.readResource({
      uri: `trayful://project/${id}/tables/table-1/state`,
    });
    expect(
      JSON.parse((state.contents[0] as { text: string }).text).objects[DECK].items,
    ).toHaveLength(5);
  });

  it('opens, duplicates and deletes tables', async () => {
    const opened = await call(client, 'open_table', { table: 'empty', setup: false });
    expect(opened.text).toMatch(/^Created table "empty"/);
    expect(workspace.active.tableName).toBe('empty');
    expect((await call(client, 'duplicate_table', { to: 'copy' })).isError).toBeFalsy();
    const list = JSON.parse((await call(client, 'list_projects')).text);
    expect(list.active.table).toBe('empty');
    expect(list.projects[0].tables).toEqual(['copy', 'empty', 'table-1']);
    expect((await call(client, 'delete_table', { table: 'empty' })).text).toMatch(/open another/);
    expect((await call(client, 'rename_table', { from: 'copy', to: 'spare' })).text).toBe(
      'Renamed table "copy" to "spare".',
    );
    expect((await call(client, 'delete_table', { table: 'spare' })).isError).toBeFalsy();
    const created = (await call(client, 'create_project', { name: 'X' })).text;
    // The folder beside the others, never where those are on the server.
    expect(created).toMatch(/^Created project "x" in the folder "x", beside the other projects/);
    expect(created).not.toContain(workspace.root);
    expect((await call(client, 'validate_project')).text).toMatch(/loads cleanly/);
  });

  it('says which table file it cannot open, not where it is on the server', async () => {
    await mkdir(path.join(workspace.root, 'game', 'tables', 'broken.json'), { recursive: true });
    const opened = await call(client, 'open_table', { table: 'broken' });
    expect(opened.isError).toBe(true);
    expect(opened.text).toBe(
      'Could not open tables/broken.json: the file cannot be read (EISDIR).',
    );
  });

  it('saves the table as a setup, and asks before replacing one', async () => {
    const saved = await call(client, 'save_setup', { name: 'Mid game' });
    expect(saved.text).toMatch(/^Saved the table as setup "mid-game" \(setups\/mid-game\.yaml\)/);
    expect(workspace.project(session.projectId).setups['mid-game']).toBeDefined();
    const again = await call(client, 'save_setup', { name: 'Mid game' });
    expect(again.isError).toBe(true);
    expect(again.text).toMatch(/already a setup "mid-game"/);
    expect(
      (await call(client, 'save_setup', { name: 'Mid game', replace: true })).isError,
    ).toBeFalsy();
  });

  it('lists, reads, changes, renames and deletes setups, and picks the default', async () => {
    const listed = (await call(client, 'list_setups')).text;
    expect(listed).toMatch(
      /- 2-player: "[^"]+" \(setups\/2-player\.yaml, \d+ steps, the default\)/,
    );
    expect(listed).not.toContain(workspace.root);
    const yaml = (await call(client, 'read_setup', { setup: '2-player' })).text;
    expect(yaml).toContain('deal: { from: actions');
    const without = yaml.replace(/^ {2}- deal: \{ from: actions.*\n/m, '');
    expect((await call(client, 'write_setup', { setup: '2-player', yaml: without })).text).toBe(
      'Wrote setup "2-player" (setups/2-player.yaml).',
    );
    expect((await call(client, 'read_setup', { setup: '2-player' })).text).toBe(without);
    const broken = await call(client, 'write_setup', { setup: '2-player', yaml: 'steps: 3' });
    expect(broken.isError).toBe(true);
    expect((await call(client, 'read_setup', { setup: '2-player' })).text).toBe(without);

    expect((await call(client, 'rename_setup', { setup: '2-player', name: 'Duel' })).text).toBe(
      'Setup "2-player" is now called "Duel".',
    );
    expect((await call(client, 'set_default_setup', { setup: '2-player-farms' })).text).toBe(
      'New tables now start from setup "2-player-farms".',
    );
    expect((await call(client, 'delete_setup', { setup: '2-player-farms' })).text).toBe(
      'Deleted setup "2-player-farms" (changed setups/2-player-farms.yaml, trayful.yaml).',
    );
    expect((await call(client, 'list_setups')).text).toMatch(
      /^Setups:\n- 2-player: "Duel" .*\nNo default: new tables lay everything out in rows\.$/,
    );
    expect((await call(client, 'set_default_setup', { setup: false })).text).toBe(
      'New tables now start with no setup.',
    );
    expect((await call(client, 'read_setup', { setup: 'nope' })).text).toBe(
      'There is no setup "nope".',
    );
  });

  it('creates a setup from YAML, and shows what a setup lays out without a table', async () => {
    const yaml = 'steps:\n  - place: { deck: actions }\n    at: [20, 20]\n    shuffle: true\n';
    const made = await call(client, 'create_setup', { name: 'Just the deck', yaml });
    expect(made.text).toMatch(/^Created setup "just-the-deck" \(setups\/just-the-deck\.yaml\)/);
    expect((await call(client, 'read_setup', { setup: 'just-the-deck' })).text).toContain(
      'name: Just the deck',
    );
    expect((await call(client, 'create_setup', { name: 'Just the deck', yaml })).text).toMatch(
      /already a setup "just-the-deck"/,
    );
    const broken = await call(client, 'create_setup', {
      name: 'Broken',
      yaml: 'steps:\n  - place: { deck: nope }\n    at: [0, 0]\n',
    });
    expect(broken.isError).toBe(true);
    expect(broken.text).toMatch(/setups\/broken\.yaml/);
    expect(workspace.project(session.projectId).setups.broken).toBeUndefined();
    expect((await call(client, 'create_setup', { name: 'List', yaml: '- 1' })).isError).toBe(true);

    const before = session.engine.state;
    const preview = await call(client, 'preview_setup', { setup: 'just-the-deck' });
    expect(preview.text).toMatch(
      /^Setup "just-the-deck", laid out on a table made only to look at:/,
    );
    expect(preview.text).toContain('deck:actions');
    expect(session.engine.state).toBe(before);
    const farms = await call(client, 'preview_setup', { setup: '2-player-farms', players: 2 });
    expect(farms.text).toMatch(/^Setup "2-player-farms" for 2 players/);
    expect((await call(client, 'preview_setup', { setup: 'nope' })).text).toBe(
      'There is no setup "nope".',
    );
  });

  it('takes cards out of the setups that use them only when asked', async () => {
    const refused = await call(client, 'set_inventory', { type: 'action-card', entries: [] });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/^The setups "[^"]+", "[^"]+" use what that change takes away/);
    expect(refused.content[1]?.text).toMatch(/fromSetups: true/);
    const emptied = await call(client, 'set_inventory', {
      type: 'action-card',
      entries: [],
      fromSetups: true,
    });
    expect(emptied.text).toMatch(/^The box now holds 0 "action-card" components/);
    expect((await call(client, 'read_setup', { setup: '2-player' })).text).not.toContain('actions');
  });

  it('designs a component type and puts it in the box', async () => {
    const added = await call(client, 'upsert_type', {
      definition: {
        id: 'event-card',
        is: 'piece',
        size: [63, 88],
        flippable: true,
        stackable: true,
        fields: { title: 'string' },
        face: { fill: '#ffffff', labels: [{ field: 'title', at: [5, 5] }] },
      },
    });
    expect(added.text).toMatch(/Added type "event-card" in library\/cards\.yaml/);
    const box = await call(client, 'set_inventory', {
      type: 'event-card',
      entries: [{ deck: 'events', items: [{ title: 'Storm', count: 2 }, { title: 'Feast' }] }],
    });
    expect(box.text).toMatch(/3 "event-card" components/);
    expect((session.engine.state.objects['deck:events'] as Stack).items).toHaveLength(3);

    const broken = await call(client, 'upsert_type', {
      definition: { id: 'event-card', is: 'piece', size: [63, 88] },
    });
    expect(broken.isError).toBe(true);
    expect(broken.text).toMatch(/would break the project/);
  });

  it('serves the docs to agents', async () => {
    const index = await client.readResource({ uri: 'trayful://docs' });
    const text = (index.contents[0] as { text: string }).text;
    expect(text).toContain('howto/');
    const page = await client.readResource({ uri: 'trayful://docs/reference/library.md' });
    expect((page.contents[0] as { text: string }).text).toContain('# Library');
  });

  it('says why a snapshot is not possible without a browser', async () => {
    const r = await call(client, 'snapshot');
    expect(r.isError).toBe(true);
    expect(r.text).toContain('No browser');
  });
});

describe('MCP over HTTP', () => {
  let server: RunningServer;
  beforeEach(async () => {
    server = await startServer({
      projectDir: await scratchProject(),
      port: 0,
      seed: 3,
      appDir: '/nonexistent',
    });
  });
  afterEach(() => server.close());

  it('plays on the same table as the browser, and gets snapshots from it', async () => {
    // A stand-in browser that answers snapshot requests with a tiny PNG.
    const browser = new WebSocket(server.url.replace('http', 'ws') + '/ws');
    browser.on('message', (data) => {
      const message = JSON.parse(frameText(data)) as ServerMessage;
      if (message.type === 'snapshot-request') {
        browser.send(
          JSON.stringify({
            type: 'snapshot',
            id: message.id,
            png: Buffer.from('png!').toString('base64'),
          }),
        );
      }
    });
    // The table is open in the browser once its first state arrives.
    await new Promise((resolve) => browser.once('message', resolve));

    const client = new Client({ name: 'test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)));
    await call(client, 'join_table', { name: 'Claude' });
    await call(client, 'draw', { from: DECK, to: [0, 300], face: 'up' });
    expect((server.session.engine.state.objects[DECK] as Stack).items).toHaveLength(4);

    const snap = await call(client, 'snapshot');
    expect(snap.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(Buffer.from(snap.content[0]!.data!, 'base64').toString()).toBe('png!');

    // A surface the table does not have cannot be pictured.
    const missing = await call(client, 'snapshot', { surface: 'nowhere' });
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain('no surface "nowhere"');

    await client.close();
    browser.close();
  });

  it('asks the browser to draw a component type', async () => {
    const browser = new WebSocket(server.url.replace('http', 'ws') + '/ws');
    const requests: unknown[] = [];
    browser.on('message', (data) => {
      const message = JSON.parse(frameText(data)) as ServerMessage;
      if (message.type === 'render-request') {
        requests.push(message.component);
        browser.send(JSON.stringify({ type: 'snapshot', id: message.id, png: 'cG5nIQ==' }));
      }
    });
    // The table is open in the browser once its first state arrives.
    await new Promise((resolve) => browser.once('message', resolve));
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)));
    const picture = await call(client, 'render_component', { type: 'worker', face: 'up' });
    expect(picture.content[0]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(requests).toEqual([{ type: 'worker', data: { player: 'red' }, face: 'up' }]);
    expect((await call(client, 'render_component', { type: 'nope' })).isError).toBe(true);
    await client.close();
    browser.close();
  });

  it("takes pictures only from the host's browser, and never shows guests the requests", async () => {
    // A guest who joined through an invite, watching from elsewhere through a tunnel.
    const remote = { 'x-forwarded-for': '203.0.113.9' };
    const { token } = await server.workspace.players.invite(server.session.projectId, 'table-1');
    const invite = await fetch(`${server.url}/join/${token}`, {
      headers: remote,
      redirect: 'manual',
    });
    const inviteCookie = invite.headers.get('set-cookie')!.split(';')[0]!;
    const join = await fetch(`${server.url}/api/join`, {
      method: 'POST',
      headers: { ...remote, cookie: inviteCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Mallory' }),
    });
    const cookie = `${inviteCookie}; ${join.headers.get('set-cookie')!.split(';')[0]}`;
    const guest = new WebSocket(server.url.replace('http', 'ws') + '/ws', {
      headers: { ...remote, cookie },
    });
    const seenByGuest: string[] = [];
    guest.on('message', (data) =>
      seenByGuest.push((JSON.parse(frameText(data)) as ServerMessage).type),
    );
    await new Promise((resolve) => guest.once('message', resolve));

    const client = new Client({ name: 'test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`)));
    // With only a guest watching, there is no one to draw.
    expect((await call(client, 'snapshot')).text).toContain('No browser');

    const host = new WebSocket(server.url.replace('http', 'ws') + '/ws');
    host.on('message', (data) => {
      const message = JSON.parse(frameText(data)) as ServerMessage;
      if (message.type !== 'snapshot-request') return;
      // The guest races to answer first with a picture of their own making.
      const forged = Buffer.from('forged').toString('base64');
      guest.send(JSON.stringify({ type: 'snapshot', id: message.id, png: forged }));
      setTimeout(() => {
        host.send(JSON.stringify({ type: 'snapshot', id: message.id, png: 'cG5nIQ==' }));
      }, 50);
    });
    await new Promise((resolve) => host.once('message', resolve));
    const snap = await call(client, 'snapshot');
    expect(Buffer.from(snap.content[0]!.data!, 'base64').toString()).toBe('png!');
    expect(seenByGuest).not.toContain('snapshot-request');

    await client.close();
    host.close();
    guest.close();
  });

  it('keeps each agent in a session of its own, so two agents are two players', async () => {
    const connect = async (name: string) => {
      const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
      const client = new Client({ name: 'test', version: '0' });
      await client.connect(transport);
      await call(client, 'join_table', { name });
      return { client, transport };
    };
    const ada = await connect('Ada');
    const bo = await connect('Bo');
    await call(ada.client, 'draw', { from: DECK, to: 'hand:ada' });
    expect((await call(ada.client, 'describe_table')).text).toContain('Your hand (hand:ada');
    const seenByBo = (await call(bo.client, 'describe_table')).text;
    expect(seenByBo).not.toContain('Your hand');
    expect(seenByBo).toContain('hidden; "hand:<player>" as "to" gives them pieces): ada 1');
    expect((await call(bo.client, 'undo')).text).toContain('Nothing of yours');

    // An ended session, or one Trayful never opened, is gone: the client must connect again.
    const id = bo.transport.sessionId!;
    await bo.transport.terminateSession();
    const gone = await fetch(`${server.url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-session-id': id,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(gone.status).toBe(404);
    // Without a session, only an initialize is answered, and it leaves nothing open.
    const unasked = await fetch(`${server.url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(unasked.status).toBe(400);
    await ada.client.close();
    await bo.client.close();
  });

  it('keeps a session started on this computer for requests from this computer', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`));
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(transport);
    // The same id through a tunnel is no host request at all.
    const remote = await fetch(`${server.url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-forwarded-for': '203.0.113.9',
        'mcp-session-id': transport.sessionId!,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(remote.status).toBe(403);
    // Nor may anyone else end it: not from elsewhere, nor from another website.
    const id = transport.sessionId!;
    const others: Record<string, string>[] = [
      { 'x-forwarded-for': '203.0.113.9' },
      { origin: 'https://evil.example' },
    ];
    for (const headers of others) {
      const ended = await fetch(`${server.url}/mcp`, {
        method: 'DELETE',
        headers: { ...headers, 'mcp-session-id': id },
      });
      expect(ended.status).toBe(403);
    }
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    await client.close();
  });

  it('refuses MCP requests from other websites', async () => {
    const response = await fetch(`${server.url}/mcp`, {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{}',
    });
    expect(response.status).toBe(403);
  });
});
