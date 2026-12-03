import { expect, test, type CDPSession, type Page } from '@playwright/test';
import type { Piece, Stack } from '@trayful/core';
import { DECK, freshTable, openTable, screen, table } from './helpers.js';

// A tablet in landscape: touch only, no mouse hover and no keyboard.
test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

interface Finger {
  x: number;
  y: number;
}

/** Puts fingers down, moves them along in steps, and lifts them, as a person would. */
async function gesture(cdp: CDPSession, from: Finger[], to: Finger[], steps = 8) {
  const at = (t: number) =>
    from.map((f, i) => ({ x: f.x + (to[i]!.x - f.x) * t, y: f.y + (to[i]!.y - f.y) * t, id: i }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let step = 1; step <= steps; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(step / steps),
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const viewport = (page: Page) =>
  page.evaluate(() => {
    const state = window.__trayful!.store.getState() as unknown as {
      viewports: Record<string, { x: number; y: number; scale: number }>;
    };
    return state.viewports.centre!;
  });

test('a tablet pinches to zoom, slides two fingers to pan, double-taps and long-presses', async ({
  page,
}) => {
  await openTable(page);
  const cdp = await page.context().newCDPSession(page);
  const deck = (await table(page)).objects[DECK] as Stack;
  const top = deck.items.at(-1)!;

  // A tap selects the pile, as a click does.
  const from = await screen(page, deck.pos[0], deck.pos[1]);
  await page.touchscreen.tap(from.x, from.y);
  await expect
    .poll(() => page.evaluate(() => window.__trayful!.store.getState().selection))
    .toEqual([DECK]);

  // One finger drags the top card off the deck, as a mouse does.
  const to = await screen(page, deck.pos[0], deck.pos[1] + 110);
  await gesture(cdp, [from], [to]);
  await expect.poll(async () => ((await table(page)).objects[DECK] as Stack).items.length).toBe(4);
  const card = (await table(page)).objects[top] as Piece;

  // Double-tap turns it over, as a double click does.
  const at = await screen(page, card.pos[0], card.pos[1]);
  await page.touchscreen.tap(at.x, at.y);
  await page.touchscreen.tap(at.x, at.y);
  await expect
    .poll(async () => ((await table(page)).objects[top] as Piece).face)
    .not.toBe(card.face);

  // Holding a finger on it shows it large; the next touch puts it away.
  const magnifier = page.getByRole('img', { name: 'Magnified piece' });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await expect(magnifier).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(magnifier).toBeVisible();
  await page.screenshot({ path: 'test-results/touch-magnified.png' });
  await page.touchscreen.tap(40, 400);
  await expect(magnifier).toBeHidden();

  // Holding a finger on empty table points there for everyone, as Alt+click does.
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 60, y: 500 }],
  });
  await expect(page.locator('.point-ripple')).toBeAttached();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  // Buttons are big enough for a finger.
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  const undo = await page.getByRole('button', { name: 'Undo' }).boundingBox();
  expect(undo!.height).toBe(44);
  await page.screenshot({ path: 'test-results/touch-toolbar.png' });

  // Two fingers spreading apart zoom in around the point between them.
  const before = await viewport(page);
  const middle = { x: 600, y: 420 };
  const world = (v: { x: number; y: number; scale: number }, p: Finger) => [
    (p.x - v.x) / v.scale,
    (p.y - v.y) / v.scale,
  ];
  await gesture(
    cdp,
    [
      { x: middle.x - 50, y: middle.y },
      { x: middle.x + 50, y: middle.y },
    ],
    [
      { x: middle.x - 100, y: middle.y },
      { x: middle.x + 100, y: middle.y },
    ],
  );
  const zoomed = await viewport(page);
  expect(zoomed.scale / before.scale).toBeCloseTo(2, 1);
  const [x, y] = world(zoomed, middle);
  const [x0, y0] = world(before, middle);
  expect(x).toBeCloseTo(x0!, 0);
  expect(y).toBeCloseTo(y0!, 0);

  // Two fingers sliding together pan the table without zooming, and move no piece.
  const pieces = (await table(page)).objects;
  await gesture(
    cdp,
    [
      { x: 500, y: 400 },
      { x: 600, y: 400 },
    ],
    [
      { x: 560, y: 460 },
      { x: 660, y: 460 },
    ],
  );
  const panned = await viewport(page);
  expect(panned.scale).toBeCloseTo(zoomed.scale);
  expect(panned.x - zoomed.x).toBeCloseTo(60, 0);
  expect(panned.y - zoomed.y).toBeCloseTo(60, 0);
  expect((await table(page)).objects).toEqual(pieces);
});
