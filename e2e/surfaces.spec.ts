import { expect, test, type Page } from '@playwright/test';
import type { Stack } from '@trayful/core';
import { agent, agree, answer, DECK, freshTable, openTable, screen, table } from './helpers.js';

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

/** Drags on the page between two points of the same surface, in millimetres. */
async function dragOn(page: Page, surface: string, from: [number, number], to: [number, number]) {
  const a = await screen(page, ...from, surface);
  const b = await screen(page, ...to, surface);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

test('surfaces show as tiles a viewer switches on and off', async ({ page, baseURL }) => {
  await openTable(page);
  // A table without surfaces has no chips, and one canvas fills the window.
  await expect(page.getByRole('navigation', { name: 'Surfaces' })).toHaveCount(0);

  const { call, client } = await agent(baseURL!);
  await call('add_surface', { id: 'side', name: 'Side table' });
  await call('move', { ids: ['worker.red.1'], to: 'surface:side' });

  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  await expect(chips.getByRole('button', { name: 'Centre', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(chips.getByRole('button', { name: 'Side table', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('[data-surface]')).toHaveCount(2);
  await expect(page.locator('[data-surface=side]')).toContainText('Side table');
  await page.screenshot({ path: 'test-results/surfaces-tiles.png' });

  // A piece dragged on the side tile stays on that surface.
  const worker = (await table(page)).objects['worker.red.1']!;
  await dragOn(page, 'side', worker.pos, [worker.pos[0] + 30, worker.pos[1]]);
  await expect
    .poll(async () => (await table(page)).objects['worker.red.1']!.pos[0])
    .toBe(worker.pos[0] + 30);
  expect((await table(page)).objects['worker.red.1']!.surface).toBe('side');

  // Switching the side off leaves the Centre alone; a change there makes its chip pulse.
  const side = chips.getByRole('button', { name: 'Side table', exact: true });
  await side.click();
  await expect(side).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-surface]')).toHaveCount(1);
  await call('move', { ids: ['worker.red.1'], by: [10, 0] });
  await expect(side).toHaveClass(/pulse/);

  // The choice is kept in this browser for this table.
  await page.reload();
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await expect(chips.getByRole('button', { name: 'Side table', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await chips.getByLabel('View').selectOption('all');
  await expect(page.locator('[data-surface]')).toHaveCount(2);

  // A number key shows one tile on its own until Escape.
  await page.keyboard.press('2');
  await expect(page.locator('[data-surface]')).toHaveCount(1);
  await expect(page.locator('[data-surface=side]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-surface]')).toHaveCount(2);
  await client.close();
});

test('a card played from the hand lands on the tile it is dropped on', async ({
  page,
  baseURL,
}) => {
  await openTable(page);
  const { call, client } = await agent(baseURL!);
  await call('add_surface', { id: 'side', name: 'Side table' });
  const deck = (await table(page)).objects[DECK] as Stack;
  const me = await page.evaluate(
    () =>
      (window.__trayful!.store.getState() as unknown as { me: { player: { id: string } } }).me
        .player.id,
  );
  await call('draw', { from: deck.id, to: `hand:${me}` });
  await expect(page.locator('.hand-card')).toHaveCount(1);

  const card = (await page.locator('.hand-card').getAttribute('data-id'))!;
  const tile = (await page.locator('[data-surface=side]').boundingBox())!;
  const at = await screen(page, 0, 0, 'side');
  await page.locator('.hand-card').dragTo(page.locator('[data-surface=side]'), {
    targetPosition: { x: at.x - tile.x, y: at.y - tile.y },
  });
  await expect(page.locator('.hand-card')).toHaveCount(0);
  const played = (await table(page)).objects[card]!;
  expect(played.surface).toBe('side');
  expect(played.pos[0]).toBeCloseTo(0, 0);
  await client.close();
});

test('pieces move between surfaces by dragging and from the toolbar', async ({ page, baseURL }) => {
  await openTable(page);
  const { call, client } = await agent(baseURL!);
  await call('add_surface', { id: 'side', name: 'Side table' });
  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  await expect(page.locator('[data-surface=side]')).toBeVisible();
  const on = async (id: string) => (await table(page)).objects[id]!;

  // Dragged from the Centre onto the side tile, a worker lands under the pointer there.
  const worker = await on('worker.red.1');
  const from = await screen(page, ...worker.pos);
  const to = await screen(page, 20, 10, 'side');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await expect(page.locator('[data-surface=side]')).toHaveClass(/drop-target/);
  // Its own tile clips it at the edge, so a copy follows the pointer above the tiles.
  await expect(page.locator('.drag-ghost')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  await expect.poll(async () => (await on('worker.red.1')).surface).toBe('side');
  const landed = await on('worker.red.1');
  expect(landed.pos[0]).toBeCloseTo(20, 0);
  expect(landed.pos[1]).toBeCloseTo(10, 0);

  // Dropped on a chip, a piece goes to free room on that surface, shown or not.
  const back = await screen(page, 20, 10, 'side');
  const chip = (await chips.getByRole('button', { name: 'Centre', exact: true }).boundingBox())!;
  await page.mouse.move(back.x, back.y);
  await page.mouse.down();
  await page.mouse.move(back.x, back.y - 40, { steps: 5 });
  await page.mouse.move(chip.x + chip.width / 2, chip.y + chip.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await on('worker.red.1')).surface).toBeUndefined();

  // The toolbar sends the selection to another surface.
  const second = await on('worker.red.2');
  const at = await screen(page, ...second.pos);
  await page.mouse.click(at.x, at.y);
  await page.getByRole('button', { name: 'Send to' }).click();
  await page.getByRole('menuitem', { name: 'Side table' }).click();
  await expect.poll(async () => (await on('worker.red.2')).surface).toBe('side');
  await client.close();
});

test('the chip row adds, changes and removes surfaces', async ({ page }) => {
  await openTable(page);
  const { call, client } = await agent(new URL(page.url()).origin);
  await call('add_surface', { id: 'side', name: 'Side table' });
  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  const surfaces = async () => (await table(page)).surfaces ?? [];

  await chips.getByRole('button', { name: 'Add a surface' }).click();
  await page.getByRole('menuitem', { name: 'Add a seat…' }).click();
  await answer(page, 'Red player', 'Add');
  await expect(chips.getByRole('button', { name: 'Red player', exact: true })).toBeVisible();
  expect(await surfaces()).toContainEqual({ id: 'red-player', name: 'Red player', seat: true });

  // Sitting down makes it this viewer's own.
  await chips.getByRole('button', { name: 'Change Red player' }).click();
  await page.getByRole('menuitem', { name: 'Sit here' }).click();
  await expect(chips.locator('.chip.mine')).toContainText('Red player');
  await page.screenshot({ path: 'test-results/surfaces-chips.png' });

  await chips.getByRole('button', { name: 'Change Red player' }).click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  await answer(page, 'Rouge', 'Rename');
  await expect(chips.getByRole('button', { name: /^Rouge/ }).first()).toBeVisible();

  // Removing a surface sends what lies on it to the Centre.
  await call('move', { ids: ['worker.red.1'], to: 'surface:side' });
  await chips.getByRole('button', { name: 'Change Side table' }).click();
  await page.getByRole('menuitem', { name: 'Remove…' }).click();
  await agree(page, 'Remove');
  await expect(page.locator('[data-surface=side]')).toHaveCount(0);
  expect((await table(page)).objects['worker.red.1']!.surface).toBeUndefined();
  await client.close();
});

test('a new table starts from the setup picked, and starts over the same way', async ({ page }) => {
  await openTable(page);
  const menu = page.getByRole('combobox', { name: 'Table' });
  await menu.selectOption({ label: 'New table…' });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Set up as' }).selectOption('Two players, own farms');
  await answer(page, 'farms', 'Create');
  await page.waitForURL(/table=farms/);
  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  await expect(chips.locator('.chip', { hasText: 'Red farm' })).toContainText('2 waiting');

  // The cards dealt to the seat go to whoever sits down there.
  await chips.getByRole('button', { name: 'Change Red farm' }).click();
  await page.getByRole('menuitem', { name: 'Sit here' }).click();
  await expect(page.locator('.hand-card')).toHaveCount(2);
  await expect(chips.locator('.chip', { hasText: 'Red farm' })).not.toContainText('waiting');

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Start over…' }).click();
  await expect(dialog).toContainText('set up as "Two players, own farms"');
  await agree(page, 'Start over');
  await expect(chips.getByRole('button', { name: /^Green farm/ })).toBeVisible();

  await menu.selectOption({ label: 'Delete this table…' });
  await agree(page, 'Delete');
  await page.waitForURL((url) => !url.search.includes('farms'));
});

test('a setup for one or two players is set up again for the players who sat down', async ({
  page,
}) => {
  await page.goto('/?project=roll-and-write');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await page.getByRole('combobox', { name: 'Table' }).selectOption({ label: 'New table…' });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Set up as' }).selectOption('One or two players');
  await dialog.getByRole('combobox', { name: 'Players' }).selectOption('2 players');
  await answer(page, 'duo', 'Create');
  await page.waitForURL(/table=duo/);
  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  await expect(chips.getByRole('button', { name: 'Second player', exact: true })).toBeVisible();

  // Only the host sits down, so the toolbar offers to set the table up for one.
  await chips.getByRole('button', { name: 'Change First player' }).click();
  await page.getByRole('menuitem', { name: 'Sit here' }).click();
  await page.getByRole('button', { name: 'Set up for 1 player?' }).click();
  await expect(chips.getByRole('button', { name: 'Second player', exact: true })).toHaveCount(0);
  await expect(chips.getByRole('button', { name: 'Box', exact: true })).toBeVisible();
  await expect(chips.locator('.chip.mine')).toContainText('First player');
  expect((await table(page, 'roll-and-write', 'duo')).objects['sheet.2']!.surface).toBe('box');

  await page.getByRole('combobox', { name: 'Table' }).selectOption({ label: 'Delete this table…' });
  await agree(page, 'Delete');
  await page.waitForURL((url) => !url.search.includes('duo'));
});
