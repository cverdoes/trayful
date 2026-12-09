import { expect, test } from '@playwright/test';
import { agree, answer, libraryFile } from './helpers.js';

test('players open the rules beside the table and pick a player aid', async ({ page }) => {
  await page.goto('/?project=harvest-moon');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await page.getByRole('button', { name: 'Rules', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Rules' });
  await expect(panel.getByRole('heading', { name: 'Harvest Moon rules' })).toBeVisible();
  await expect(panel.getByRole('img', { name: 'The farm board' })).toBeVisible();
  await panel.getByRole('combobox', { name: 'Document' }).selectOption({ label: 'Turn summary' });
  await expect(panel.getByRole('heading', { name: 'Turn summary' })).toBeVisible();
  // The table can still be played with the panel open; Esc closes it.
  await panel.getByRole('combobox', { name: 'Document' }).press('Escape');
  await expect(panel).toBeHidden();
});

test('the host writes a player aid on the Rules page and players see it at once', async ({
  page,
}) => {
  await page.goto('/?project=harvest-moon');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await page.getByRole('combobox', { name: 'Table' }).selectOption({ label: 'New project…' });
  await page.getByRole('dialog').getByLabel('Start from').selectOption('starter');
  await answer(page, 'Rulebook', 'Create');
  await page.waitForURL(/project=rulebook/);

  await page.goto('/?project=rulebook&design&rules');
  const main = page.getByRole('main', { name: 'Rules' });
  await expect(main).toContainText('No rules yet');
  await page.getByRole('button', { name: 'New document' }).click();
  await answer(page, 'Scoring aid', 'Start');
  const text = main.getByRole('textbox', { name: 'Markdown of rules/scoring-aid.md' });
  await expect(text).toHaveValue('# Scoring aid\n\n');
  await text.fill('# Scoring aid\n\n- **Gold**: 3 points\n\n<script>alert(1)</script>\n');
  // The preview shows it as players will, HTML as text.
  const preview = main.getByRole('article', { name: 'How players see it' });
  await expect(preview.locator('strong')).toHaveText('Gold');
  await expect(preview).toContainText('<script>alert(1)</script>');
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByRole('status')).toContainText('Saved');
  expect(await libraryFile(page, 'rulebook', 'rules/scoring-aid.md')).toContain('3 points');

  await page
    .getByRole('group', { name: 'Mode' })
    .getByRole('button', { name: 'Play', exact: true })
    .click();
  await page.getByRole('button', { name: 'Rules', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Rules' })).toContainText('Gold: 3 points');

  // Deleting it leaves the page as it started.
  await page.goto('/?project=rulebook&design&rules');
  await main.getByRole('button', { name: 'Actions for Scoring aid' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await agree(page, 'Delete');
  await expect(main).toContainText('No rules yet');
});
