import { expect, test, type Page } from '@playwright/test';
import { freshTable, inviteGuest, openTable } from './helpers.js';

// A browser that has never seen the tours, unlike the other specs' browsers.
test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

const card = (page: Page) => page.getByRole('dialog', { name: 'Welcome to the table' });

/** The titles of every step, going through the tour with Next to the end. */
async function titles(page: Page): Promise<string[]> {
  const seen: string[] = [];
  const tour = page.locator('.ui-coach');
  await expect(tour).toBeVisible();
  while (await tour.isVisible()) {
    seen.push((await tour.locator('h2').textContent()) ?? '');
    await tour.getByRole('button', { name: /^(Next|Done)$/ }).click();
  }
  return seen;
}

test('the tour starts on the table, and comes back until it is put away', async ({ page }) => {
  await openTable(page);
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();

  // The arrow keys go on and back; the step points at the switch, with a ring around it.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Design, play and playtests' })).toBeVisible();
  await expect(page.locator('.ui-coach-ring')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(card(page)).toBeVisible();

  // Escape closes it, and it comes back next time.
  await page.keyboard.press('Escape');
  await expect(page.locator('.ui-coach')).toHaveCount(0);
  await openTable(page);
  await expect(card(page)).toBeVisible();

  // Ticked, it does not.
  await page.getByLabel("Don't show this again").check();
  await page.getByRole('button', { name: 'Close the tour' }).click();
  await openTable(page);
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
  await expect(page.locator('.ui-coach')).toHaveCount(0);

  // It can be taken again from the More menu and from Help.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Take the tour' }).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('button', { name: 'Take the tour' }).click();
  await expect(card(page)).toBeVisible();
});

test('the host goes through every step, and the end puts the tour away', async ({ page }) => {
  await openTable(page);
  const steps = await titles(page);
  expect(steps[0]).toBe('Welcome to the table');
  expect(steps).toContain('Design, play and playtests');
  expect(steps.at(-1)).toBe('Help and more');
  await openTable(page);
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
  await expect(page.locator('.ui-coach')).toHaveCount(0);
});

test("a player gets the tour without the host's steps", async ({ page, browser }) => {
  // The table the invite is for, whichever table this server opened last.
  await page.goto('/?project=harvest-moon&table=table-1');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  const { context, guest } = await inviteGuest(page, browser, 'Tove', {
    'x-forwarded-for': '203.0.113.9',
  });
  await expect(guest.getByRole('dialog', { name: 'Welcome to the table' })).toBeVisible();
  const steps = await titles(guest);
  expect(steps).not.toContain('Design, play and playtests');
  expect(steps).not.toContain('Tables and projects');
  expect(steps.at(-1)).toBe('Help and more');
  await context.close();
});

test('on a narrow window the tour is a sheet along the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await openTable(page);
  await expect(card(page)).toHaveClass(/ui-coach-sheet/);
});

test('the designer has a tour of its own, taken again from its Help menu', async ({ page }) => {
  await openTable(page);
  await expect(card(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Design' }).click();
  await expect(page.getByRole('dialog', { name: 'Welcome to the designer' })).toBeVisible();
  const steps = await titles(page);
  expect(steps).toEqual([
    'Welcome to the designer',
    'Four pages',
    'Your components',
    'Its faces',
    'Its properties',
    'Saved as you go',
    'Help',
  ]);
  await page.getByRole('button', { name: 'Help' }).click();
  // The menu hangs below the bar, not clipped inside it.
  const bar = await page.locator('.design-toolbar').boundingBox();
  const item = await page.getByRole('menuitem', { name: 'Take the tour' }).boundingBox();
  expect(item!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
  await page.getByRole('menuitem', { name: 'Take the tour' }).click();
  await expect(page.getByRole('dialog', { name: 'Welcome to the designer' })).toBeVisible();
});
