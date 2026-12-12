import { expect, test, type Page } from '@playwright/test';
import type { Piece, Stack } from '@trayful/core';
import { DECK, drag, freshTable, openTable, screen, table } from './helpers.js';

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

test('the piece actions slide out under the toolbar while a piece is selected', async ({
  page,
}) => {
  await openTable(page);
  const actions = page.getByRole('group', { name: 'Selected pieces' });
  await expect(actions).toBeHidden();

  const deck = (await table(page)).objects[DECK] as Stack;
  await drag(page, [deck.pos[0], deck.pos[1]], [deck.pos[0], deck.pos[1]]);
  await expect(actions.getByRole('button', { name: 'Shuffle' })).toBeVisible();
  // Under the toolbar, not in it.
  const bar = (await page.locator('.table-toolbar').boundingBox())!;
  await expect
    .poll(async () => (await actions.boundingBox())!.y)
    .toBeGreaterThanOrEqual(bar.y + bar.height);
  await page.screenshot({ path: 'test-results/piece-bar.png' });
  // The actions say their names where there is room, and are only icons where there is not.
  const shuffle = actions.getByRole('button', { name: 'Shuffle' });
  await expect(shuffle).toHaveText('Shuffle');
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(shuffle).toHaveText('');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(shuffle).toHaveText('Shuffle');

  // Esc, or the cross at its end, puts it away again.
  await page.keyboard.press('Escape');
  await expect(actions).toBeHidden();
  await drag(page, [deck.pos[0], deck.pos[1]], [deck.pos[0], deck.pos[1]]);
  await page.getByRole('button', { name: 'Clear the selection' }).click();
  await expect(actions).toBeHidden();
  expect(await page.evaluate(() => window.__trayful!.store.getState().selection)).toEqual([]);
});

test('dragging a pile with the right mouse button moves the whole pile', async ({ page }) => {
  await openTable(page);
  const deck = (await table(page)).objects[DECK] as Stack;
  const from = await screen(page, deck.pos[0], deck.pos[1]);
  const to = await screen(page, deck.pos[0] + 120, deck.pos[1] + 40);
  // The browser's own menu stays shut over the pile.
  const menus = page.evaluate(
    () =>
      new Promise<boolean[]>((resolve) => {
        const seen: boolean[] = [];
        addEventListener('contextmenu', (e) => seen.push(e.defaultPrevented));
        addEventListener('mouseup', () => setTimeout(() => resolve(seen), 50), { once: true });
      }),
  );
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up({ button: 'right' });

  await expect
    .poll(async () => ((await table(page)).objects[DECK] as Stack).pos[0])
    .toBeCloseTo(deck.pos[0] + 120, 0);
  const moved = (await table(page)).objects[DECK] as Stack;
  expect(moved.pos[1]).toBeCloseTo(deck.pos[1] + 40, 0);
  expect(moved.items).toEqual(deck.items);
  const shown = await menus;
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every(Boolean)).toBe(true);
});

test('plays a hand: draw, flip, undo, shuffle and restack', async ({ page }) => {
  await openTable(page);
  await expect(page.locator('.toolbar')).toContainText('Harvest Moon');

  const deck = (await table(page)).objects[DECK] as Stack;
  expect(deck.items).toHaveLength(5);
  const top = deck.items.at(-1)!;

  // Drag the top card off the deck onto empty table.
  await drag(page, [deck.pos[0], deck.pos[1]], [deck.pos[0], deck.pos[1] + 110]);
  await expect.poll(async () => ((await table(page)).objects[DECK] as Stack).items.length).toBe(4);
  const drawn = (await table(page)).objects[top] as Piece;
  expect(drawn.parent).toBeUndefined();
  expect(drawn.pos[1]).toBeCloseTo(deck.pos[1] + 110, 0);

  // Select it and flip it with the keyboard, then undo the flip.
  const faceBefore = drawn.face;
  await drag(page, [drawn.pos[0], drawn.pos[1]], [drawn.pos[0], drawn.pos[1]]);
  await expect
    .poll(() => page.evaluate(() => window.__trayful!.store.getState().selection))
    .toHaveLength(1);
  await page.keyboard.press('f');
  await expect
    .poll(async () => ((await table(page)).objects[top] as Piece).face)
    .not.toBe(faceBefore);
  await page.screenshot({ path: 'test-results/flipped.png' });
  // Turning it over changes the id the page knows it by (face down, a stand-in), and
  // it stays selected under the new one: pointing elsewhere, F flips it back.
  await expect.poll(() => selectedOneOnTable(page)).toBe(true);
  const away = await screen(page, drawn.pos[0], drawn.pos[1] + 150);
  await page.mouse.move(away.x, away.y);
  await expect.poll(() => hovered(page)).toBeUndefined();
  await page.keyboard.press('f');
  await expect.poll(async () => ((await table(page)).objects[top] as Piece).face).toBe(faceBefore);
  await expect.poll(() => selectedOneOnTable(page)).toBe(true);
  await page.keyboard.press('f');
  await expect
    .poll(async () => ((await table(page)).objects[top] as Piece).face)
    .not.toBe(faceBefore);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => ((await table(page)).objects[top] as Piece).face).toBe(faceBefore);

  // Point at the card and flip it with the keyboard, without selecting it.
  await page.keyboard.press('Escape');
  const at = await screen(page, drawn.pos[0], drawn.pos[1]);
  await page.mouse.move(at.x + 5, at.y + 5);
  // The page knows a face-down card by a stand-in id, so check that the card it lit up
  // already lies as the server has it after the undo, not as before.
  await expect.poll(() => hoveredFace(page)).toBe(faceBefore);
  const litFaceUp = await hovered(page);
  await page.keyboard.press('f');
  await expect
    .poll(async () => ((await table(page)).objects[top] as Piece).face)
    .not.toBe(faceBefore);
  expect(await page.evaluate(() => window.__trayful!.store.getState().selection)).toEqual([]);
  // The server has the flip before the page does; wait for the face-down card to light up.
  await expect.poll(async () => [undefined, litFaceUp].includes(await hovered(page))).toBe(false);
  await page.keyboard.press('f');
  await expect.poll(async () => ((await table(page)).objects[top] as Piece).face).toBe(faceBefore);

  // Tap Space to see the card large; tap again, press Esc or click to put it away.
  const magnifier = page.getByRole('img', { name: 'Magnified piece' });
  await expect.poll(() => hoveredFace(page)).toBe(faceBefore);
  await page.keyboard.press(' ');
  await expect(magnifier).toBeVisible();
  await page.screenshot({ path: 'test-results/magnified.png' });
  await page.keyboard.press(' ');
  await expect(magnifier).toBeHidden();
  await page.keyboard.press(' ');
  await expect(magnifier).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(magnifier).toBeHidden();
  await page.keyboard.press(' ');
  await expect(magnifier).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(magnifier).toBeHidden();
  expect(await page.evaluate(() => window.__trayful!.store.getState().selection)).toEqual([]);

  // Shuffle the deck from the bar of piece actions.
  const order = ((await table(page)).objects[DECK] as Stack).items;
  await drag(page, [deck.pos[0], deck.pos[1]], [deck.pos[0], deck.pos[1]]);
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await expect
    .poll(async () => ((await table(page)).objects[DECK] as Stack).items)
    .not.toEqual(order);

  // Drop the drawn card back on the deck.
  await drag(page, [drawn.pos[0], drawn.pos[1]], [deck.pos[0], deck.pos[1]]);
  await expect
    .poll(async () => ((await table(page)).objects[DECK] as Stack).items.at(-1))
    .toBe(top);

  await page.screenshot({ path: 'test-results/table.png' });
});

const hovered = (page: Page) => page.evaluate(() => window.__trayful!.store.getState().hovered);

const hoveredFace = (page: Page) =>
  page.evaluate(() => {
    const { table, hovered } = window.__trayful!.store.getState() as unknown as {
      table?: { objects: Record<string, Partial<Piece>> };
      hovered?: string;
    };
    return hovered === undefined ? undefined : table?.objects[hovered]?.face;
  });

/** Whether one piece is selected, under an id the page's table knows it by. */
function selectedOneOnTable(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const { selection, table } = window.__trayful!.store.getState();
    return selection.length === 1 && table?.objects[selection[0]!] !== undefined;
  });
}
