import { expect, test } from '@playwright/test';

const PROJECT = 'workshop';

test('the host records a playtest, then reads back what happened', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}`);
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();

  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Start playtest' }).click();
  const chip = page.locator('.playtest-chip');
  await expect(chip).toContainText('Recording');

  await page.evaluate(() => {
    const { send } = window.__trayful!.store.getState() as unknown as {
      send(message: unknown): void;
    };
    send({ type: 'command', command: { type: 'move', ids: ['deck:cards'], by: [10, 0] } });
  });
  await chip.getByRole('button').click();
  await page.getByRole('menuitem', { name: 'End playtest' }).click();
  await expect(chip).toHaveCount(0);

  await page
    .getByRole('group', { name: 'Mode' })
    .getByRole('button', { name: 'Playtests' })
    .click();
  await expect(page).toHaveURL(/[?&]playtests(&|=|$)/);
  await page.locator('.playtest-open').last().click();
  const timeline = page.locator('.playtest-timeline');
  await expect(timeline).toContainText('moved');
  await expect(timeline).toContainText('The playtest ended');

  // Back goes to the list, then to the table.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Playtests' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
});
