import { expect, test, type Page } from '@playwright/test';
import type { Stack } from '@trayful/core';
import { DECK, freshTable, inviteGuest, openTable, screen, table } from './helpers.js';

/** The header a tunnel adds: a browser sending it is elsewhere, not on the host's computer. */
const THROUGH_A_TUNNEL = { 'x-forwarded-for': '203.0.113.9' };

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

/** What the page knows about the table: hand counts and the pieces it was sent. */
function seen(page: Page) {
  return page.evaluate(() => {
    const { table, me } = window.__trayful!.store.getState() as unknown as {
      table: { hands: Record<string, number>; objects: Record<string, { hand?: string }> };
      me: { player: { id: string } };
    };
    return {
      me: me.player.id,
      hands: table.hands,
      inHands: Object.values(table.objects)
        .filter((o) => o.hand)
        .map((o) => o.hand),
    };
  });
}

/** Drags from a table point (in mm) to the middle of the hand tray. */
async function dragToHand(page: Page, from: [number, number]) {
  const a = await screen(page, ...from);
  const tray = (await page.locator('.hand-tray').boundingBox())!;
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x, (a.y + tray.y) / 2, { steps: 5 });
  await page.mouse.move(tray.x + tray.width / 2, tray.y + tray.height / 2, { steps: 5 });
  await page.mouse.up();
}

test('two players keep their hands hidden from each other', async ({ page, browser }) => {
  // The host plays in one browser; a guest joins through the invite link in another.
  await page.goto('/');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  const { context: guest, guest: bob } = await inviteGuest(page, browser, 'Bob');

  // Each takes the top card of the deck into their hand.
  const deck = (await table(page)).objects[DECK] as Stack;
  await dragToHand(page, deck.pos);
  await expect(page.locator('.hand-card')).toHaveCount(1);
  await dragToHand(bob, deck.pos);
  await expect(bob.locator('.hand-card')).toHaveCount(1);

  const host = await seen(page);
  expect(host.hands).toEqual({ [host.me]: 1, bob: 1 });
  expect(host.inHands).toEqual([host.me]);
  const guestView = await seen(bob);
  expect(guestView.inHands).toEqual(['bob']);
  await expect(bob.getByRole('list', { name: 'Players' })).toContainText('1');
  await bob.screenshot({ path: 'test-results/guest-hand.png' });

  // The host plays their card onto the table; now both see it face up.
  const card = (await page.locator('.hand-card').getAttribute('data-id'))!;
  const spot = await screen(page, deck.pos[0] + 90, deck.pos[1] + 100);
  await page.locator('.hand-card').dragTo(page.locator('.table'), { targetPosition: spot });
  await expect(page.locator('.hand-card')).toHaveCount(0);

  await expect
    .poll(() =>
      bob.evaluate(
        (id) =>
          (
            window.__trayful!.store.getState() as unknown as {
              table: { objects: Record<string, { face: string }> };
            }
          ).table.objects[id]?.face,
        card,
      ),
    )
    .toBe('up');
  await expect(bob.locator('.activity')).toContainText('moved 1 piece');

  // The host takes back their own move; Bob's card stays in his hand.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.hand-card')).toHaveCount(1);
  await expect(bob.locator('.hand-card')).toHaveCount(1);
  await guest.close();
});

test('the hand tray resizes from its top edge and keeps its height', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  const tray = page.locator('.hand-tray');
  const before = (await tray.boundingBox())!;
  const edge = (await page.getByRole('separator', { name: 'Resize your hand' }).boundingBox())!;
  const x = edge.x + edge.width / 2;
  const y = edge.y + edge.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 100, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await tray.boundingBox())!.height).toBe(before.height + 100);

  await page.reload();
  await expect.poll(async () => (await tray.boundingBox())!.height).toBe(before.height + 100);
});

test('H shrinks the hand to a bubble that still takes cards', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await page.keyboard.press('h');
  const bubble = page.getByRole('button', { name: /Open your hand/ });
  await expect(bubble).toContainText('0');

  const deck = (await table(page)).objects[DECK] as Stack;
  await dragToHand(page, deck.pos);
  await expect(bubble).toContainText('1');
  await expect(page.locator('.hand-card')).toHaveCount(0);

  await page.reload();
  await expect(bubble).toContainText('1');
  await bubble.click();
  await expect(page.locator('.hand-card')).toHaveCount(1);
  await page.keyboard.press('h');
  await expect(bubble).toBeVisible();
});

test('an invite link that no longer works says so in a page of its own', async ({ page }) => {
  await page.goto('/join/not-a-real-invite');
  await expect(page).toHaveURL(/invite=expired/);
  await expect(page.getByRole('heading', { name: 'This invite link has expired' })).toBeVisible();
});

test('a guest on a new browser gets their hand back once the host recognises them', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  const first = await inviteGuest(page, browser, 'Anna', THROUGH_A_TUNNEL);
  const deck = (await table(page)).objects[DECK] as Stack;
  await dragToHand(first.guest, deck.pos);
  await expect(first.guest.locator('.hand-card')).toHaveCount(1);
  // Anna leaves; next time the table is at another address, so her browser has no cookie for it.
  await first.context.close();

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    extraHTTPHeaders: THROUGH_A_TUNNEL,
  });
  const anna = await context.newPage();
  await anna.goto(`/join/${first.invite}`);
  await anna.screenshot({ path: 'test-results/played-here-before.png' });
  await anna.getByRole('button', { name: "I'm Anna" }).click();
  await expect(anna.getByText('Asking the host to let you in as Anna')).toBeVisible();

  const ask = page.getByRole('dialog', { name: 'Someone is back' });
  await expect(ask).toContainText('says they are Anna');
  await page.screenshot({ path: 'test-results/someone-is-back.png' });
  await ask.getByRole('button', { name: "Yes, it's Anna" }).click();

  await anna.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await expect(anna.locator('.hand-card')).toHaveCount(1);
  expect((await seen(anna)).me).toBe('anna');
  await context.close();
});

test('a full table keeps the buttons on the right of the bar in reach', async ({
  page,
  browser,
}) => {
  await openTable(page);
  const bob = await inviteGuest(page, browser, 'Bob');
  const charlotte = await inviteGuest(page, browser, 'Charlotte');
  // A playtest recording, with a note button and whose turn it is, takes room in the bar too.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Start playtest' }).click();
  await page.getByRole('button', { name: 'Take turns' }).click();
  await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Recording/ })).toBeVisible();

  // The players give way instead, and scroll; the piece actions have a bar of their own.
  await page.evaluate((id) => {
    const state = window.__trayful!.store.getState() as unknown as { select(ids: string[]): void };
    state.select([id]);
  }, DECK);
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
  const width = page.viewportSize()!.width;
  for (const name of ['Undo', 'Rules', 'Help', 'More']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(box.x + box.width, `${name} is in the window`).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: 'test-results/players-full-bar.png' });
  await page.getByRole('button', { name: /^Recording/ }).click();
  await page.getByRole('menuitem', { name: 'Discard recording…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await bob.context.close();
  await charlotte.context.close();
});
