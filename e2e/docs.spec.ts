import { expect, test } from '@playwright/test';
import { inspectorView } from './helpers.js';

test('a question mark in the designer explains the player kit and opens the docs', async ({
  page,
  context,
}) => {
  await page.goto('/?project=harvest-moon&design');
  await inspectorView(page, 'Variants');
  const kit = page.getByRole('region', { name: 'Player kit' });
  const help = kit.getByRole('button', { name: 'What is player kit?' });
  await help.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText('Pieces every player gets a set of');
  await page.screenshot({ path: 'test-results/help-tip.png' });

  // A click keeps it open, so the link can be followed; it opens the page in a new tab.
  await help.click();
  const opened = context.waitForEvent('page');
  await tip.getByRole('link', { name: 'Learn more' }).click();
  const docs = await opened;
  await expect(docs.getByRole('heading', { name: 'Pieces for each player' })).toBeVisible();
  expect(docs.url()).toContain('?docs=howto/design-components.md#pieces-for-each-player');
  await expect(docs.locator('#pieces-for-each-player')).toBeInViewport();

  // Links between pages stay on the docs page.
  await docs.getByRole('link', { name: 'player kit' }).first().click();
  await expect(docs).toHaveURL(/\?docs=reference\/players-and-hands\.md#player-kits$/);
  await expect(docs.getByRole('heading', { name: 'Player kits' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
});

test('a page that is not in the docs says so', async ({ page }) => {
  await page.goto('/?docs=nope.md');
  await expect(page.getByRole('alert')).toContainText('No document "nope.md"');
  // Nothing outside the docs either: the page asks for no file but the docs' own.
  await page.goto('/?docs=../package.json');
  await expect(page.getByRole('alert')).toBeVisible();
});

test('the question mark sits on its heading line, clear of the field below', async ({ page }) => {
  await page.goto('/?project=harvest-moon&design');
  const basics = page.getByRole('region', { name: 'Basics' });
  const help = await basics.getByRole('button', { name: 'What is basics?' }).boundingBox();
  const heading = await basics.getByRole('heading', { name: 'Basics' }).boundingBox();
  const name = await basics.getByRole('textbox', { name: 'Name' }).boundingBox();
  expect(help!.y + help!.height).toBeLessThanOrEqual(name!.y);
  expect(Math.abs(help!.y + help!.height / 2 - (heading!.y + heading!.height / 2))).toBeLessThan(2);
});
