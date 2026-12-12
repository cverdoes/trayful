import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { TableState } from '@trayful/core';

declare global {
  // The test hook the app installs; see packages/app/src/App.tsx.
  interface Window {
    __trayful?: {
      store: {
        getState(): {
          status: string;
          selection: string[];
          hovered?: string;
          table?: { objects: Record<string, unknown> };
        };
      };
      worldToScreen(x: number, y: number, surface?: string): { x: number; y: number };
      faceToScreen?(side: 'front' | 'back', x: number, y: number): { x: number; y: number };
    };
  }
}

export const DECK = 'deck:actions';

/**
 * The whole table with real ids, as an agent reads it. The page itself shows
 * face-down cards under stand-in ids, which change when they are turned up.
 */
export async function table(
  page: Page,
  project = 'harvest-moon',
  name = 'table-1',
): Promise<TableState> {
  const { client } = await agent(new URL(page.url()).origin);
  try {
    const result = await client.readResource({
      uri: `trayful://project/${project}/tables/${name}/state`,
    });
    return JSON.parse((result.contents[0] as { text: string }).text) as TableState;
  } finally {
    await client.close();
  }
}

/** Screen position of a table point, in millimetres, on the Centre or another surface. */
export async function screen(page: Page, x: number, y: number, surface?: string) {
  return page.evaluate(([x, y, surface]) => window.__trayful!.worldToScreen(x, y, surface), [
    x,
    y,
    surface,
  ] as const);
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await screen(page, ...from);
  const b = await screen(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

/** An MCP client connected to the test server and joined as `name`, like an agent would be. */
export async function agent(baseURL: string, name = 'Claude') {
  const client = new Client({ name: 'e2e-agent', version: '0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/mcp`)));
  const agent = {
    client,
    async call(tool: string, args: Record<string, unknown> = {}) {
      const result = (await client.callTool({ name: tool, arguments: args })) as {
        content: { type: string; text?: string; data?: string }[];
        isError?: boolean;
      };
      if (result.isError) throw new Error(`${tool} failed: ${result.content[0]?.text}`);
      return result;
    },
  };
  await agent.call('join_table', { name });
  return agent;
}

/**
 * Puts the table back to how it starts, so tests do not depend on each other:
 * set up for two players, or with `setup: false` everything straight out of the box.
 */
export async function freshTable(baseURL: string, setup?: string | false) {
  const a = await agent(baseURL);
  await a.call('reset_table', { seed: 1, ...(setup === undefined ? {} : { setup }) });
  await a.client.close();
}

export async function openTable(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
}

/** The host makes the invite link to the table open on their page, and gets its token. */
async function inviteToken(host: Page): Promise<string> {
  await host.getByRole('button', { name: 'More' }).click();
  await host.getByRole('menuitem', { name: 'Invite players…' }).click();
  await expect(host.getByRole('dialog', { name: 'Invite players' })).toContainText(
    'only reachable',
  );
  await host.getByRole('button', { name: 'Close' }).click();
  const params = new URL(host.url()).searchParams;
  // Another project's table can have the same name, and its invite may be newer.
  const project = await host.evaluate(() => {
    const state = window.__trayful!.store.getState() as { view?: { project: string } };
    return state.view?.project;
  });
  const { root } = (await (await host.request.get('/api/health')).json()) as { root: string };
  const { invites } = JSON.parse(
    await readFile(path.join(root, '.trayful', 'players.json'), 'utf8'),
  ) as { invites: { token: string; project: string; table: string }[] };
  const table = params.get('table') ?? 'table-1';
  return invites.findLast((i) => i.table === table && i.project === project)!.token;
}

/**
 * The host invites players to the table open on their page, and a guest joins
 * through the link in a browser of their own. Close the guest's context when done.
 * `headers` go with every request of the guest's browser, such as the header a
 * tunnel adds, which makes them someone elsewhere rather than on the host's computer.
 */
export async function inviteGuest(
  host: Page,
  browser: Browser,
  name: string,
  headers: Record<string, string> = {},
) {
  const invite = await inviteToken(host);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: headers,
  });
  const guest = await context.newPage();
  await guest.goto(`/join/${invite}`);
  await guest.getByLabel('Your name').fill(name);
  await guest.getByRole('button', { name: 'Join' }).click();
  await guest.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await expect(guest).not.toHaveURL(/join/);
  await expect(host.getByRole('list', { name: 'Players' })).toContainText(name);
  return { context, guest, invite };
}

export type Point = [number, number];

/** Where a point on the front face in the designer, in millimetres, is on the page. */
export function onFront(page: Page, [x, y]: Point) {
  return page.evaluate(([x, y]) => window.__trayful!.faceToScreen!('front', x!, y!), [x, y]);
}

export async function dragOnFront(page: Page, from: Point, to: Point) {
  const a = await onFront(page, from);
  const b = await onFront(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

export async function clickOnFront(page: Page, at: Point) {
  const p = await onFront(page, at);
  await page.mouse.click(p.x, p.y);
}

// A one-pixel PNG: the tiles an image is cut into are only rows and columns.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Adds an image on the Assets page and cuts it into `rows` by `cols` tiles. */
export async function addImage(page: Page, file: string, [rows, cols]: [number, number]) {
  const name = file
    .toLowerCase()
    .replace(/\.png$/, '')
    .replace(/ /g, '-');
  await page
    .getByLabel('Add images')
    .setInputFiles({ name: file, mimeType: 'image/png', buffer: PNG });
  const card = page.getByRole('listitem', { name });
  await card.getByLabel('Rows').fill(String(rows));
  await expect(card.locator('.tile')).toHaveCount(rows);
  await card.getByLabel('Columns').fill(String(cols));
  await expect(card.locator('.tile')).toHaveCount(rows * cols);
}

/** A file of a project, as the server has written it. */
export async function libraryFile(page: Page, project: string, file: string): Promise<string> {
  const health = (await (await page.request.get('/api/health')).json()) as { root: string };
  return readFile(path.join(health.root, project, file), 'utf8');
}

/** Switches the inspector to its Design or Variants view. */
export async function inspectorView(page: Page, view: 'Design' | 'Variants') {
  await page
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('group', { name: 'View' })
    .getByRole('button', { name: new RegExp(`^${view}`) })
    .click();
}

export async function waitSaved(page: Page) {
  await expect(page.getByRole('status')).toContainText('Saved');
}

/** Types the answer to a question asked in a dialog, and gives it with the button named. */
export async function answer(page: Page, text: string, action: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill(text);
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Says yes to a question asked in a dialog, with the button named. */
export async function agree(page: Page, action: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Adds a drop area of a kind (Grid, Points, Bag…) to the component being designed. */
export async function addDropArea(page: Page, kind: string) {
  // The drop areas have a page of their own, opened from the main one.
  const add = page
    .getByRole('region', { name: 'Drop areas' })
    .getByRole('button', { name: 'Add drop area' });
  if (!(await add.isVisible())) {
    const back = page.getByRole('button', { name: 'Back', exact: true });
    if (await back.isVisible()) await back.click();
    await page.getByRole('button', { name: /^Drop areas/ }).click();
  }
  await add.click();
  await page
    .getByRole('dialog', { name: 'Add a drop area' })
    .getByRole('button', { name: new RegExp(`^${kind}\\b`) })
    .click();
}

/** Makes a component in the designer: its name, what to start like, and what it is. */
export async function newComponent(page: Page, name: string, startLike: string) {
  await page.getByRole('button', { name: 'New component' }).click();
  const dialog = page.getByRole('dialog', { name: 'New component' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByLabel(startLike, { exact: true }).check();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await waitSaved(page);
}

interface SavedType {
  is?: string;
  container?: unknown;
  stackable?: unknown;
  values?: unknown;
  fields?: Record<string, unknown>;
  face?: { image?: unknown; layers?: unknown[]; labels?: unknown[]; fill?: string };
}

/** The component as the table has it, once a save has reached it. */
export function savedType(page: Page, id: string) {
  return page.evaluate(
    (id) =>
      (
        window.__trayful!.store.getState() as unknown as {
          view?: { types: Record<string, SavedType> };
        }
      ).view?.types[id],
    id,
  );
}
