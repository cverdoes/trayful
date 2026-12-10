import { expect, test } from '@playwright/test';
import { inviteGuest } from './helpers.js';

const PROJECT = 'workshop';
/** A guest elsewhere, as a tunnel brings them; on the host's computer they would be the host. */
const THROUGH_A_TUNNEL = { 'x-forwarded-for': '203.0.113.9' };

test('the host records a playtest, then reads back what happened', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}`);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();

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
  await page.getByRole('menuitem', { name: 'End playtest…' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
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

  // The ended playtest replays beside its timeline, a step at a time.
  const replay = page.getByRole('region', { name: 'Replay' });
  await expect(replay).toContainText('As it started');
  await expect(replay.getByRole('img', { name: 'The table at this step' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(replay).toContainText('Step 1 of 1');
  await expect(timeline.locator('[aria-current="step"]')).toContainText('moved');
  await replay.getByRole('button', { name: 'Start' }).click();
  await expect(replay).toContainText('As it started');
  await timeline.getByRole('button', { name: /moved/ }).click();
  await expect(replay).toContainText('Step 1 of 1');

  // Back goes to the list, then to the table.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Playtests' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
});

test('a guest who joins brings the offer to record, adds a note with N and answers at the end', async ({
  page,
  browser,
}) => {
  await page.goto(`/?project=${PROJECT}`);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  const { context, guest } = await inviteGuest(page, browser, 'Nora', THROUGH_A_TUNNEL);

  const nudge = page.locator('.playtest-nudge');
  await nudge.getByRole('button', { name: 'Record playtest?' }).click();
  await expect(nudge).toHaveCount(0);
  await expect(guest.locator('.playtest-chip')).toContainText('Recording');

  await guest.keyboard.press('n');
  const box = guest.getByRole('dialog', { name: 'Add a note' });
  await box.getByLabel('Note').fill('The market empties too fast');
  await box.getByRole('button', { name: 'Add note' }).click();
  await expect(page.locator('.playtest-chip')).toContainText('1 note');
  // A guest sees no count: the notes are the host's to read.
  await expect(guest.locator('.playtest-chip')).not.toContainText('note');

  await page.locator('.playtest-chip').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'End playtest…' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  // Ending asks everyone who played the questions, one prompt at a time.
  await guest
    .getByRole('dialog', { name: 'Question 1 of 3' })
    .getByRole('button', { name: '4' })
    .click();
  for (const [n, words] of [
    [2, 'Which coins to keep'],
    [3, 'A bigger market'],
  ] as const) {
    const question = guest.getByRole('dialog', { name: `Question ${n} of 3` });
    await question.getByLabel('Your answer').fill(words);
    await question.getByRole('button', { name: 'OK' }).click();
  }
  await expect(guest.getByRole('dialog', { name: /Question \d of 3/ })).toHaveCount(0);

  await page
    .getByRole('group', { name: 'Mode' })
    .getByRole('button', { name: 'Playtests' })
    .click();
  const newest = page.locator('.playtest-table tbody tr').first();
  await expect(newest.locator('td').nth(5)).toHaveText('4');
  await newest.locator('.playtest-open').click();
  await expect(page.locator('.playtest-timeline .playtest-note')).toContainText(
    'Nora noted: The market empties too fast',
  );
  const answers = page.locator('.playtest-answers');
  await expect(answers).toContainText('Average 4 of 5');
  await expect(answers).toContainText('Nora: Which coins to keep');
  await expect(answers).toContainText('Nora: A bigger market');
  await context.close();
});

test('the host deletes a finished playtest, from its page and from the list', async ({ page }) => {
  const at = { project: PROJECT, table: 'table-1' };
  for (let i = 0; i < 2; i++) {
    expect((await page.request.post('/api/playtest/start', { data: at })).ok()).toBe(true);
    expect((await page.request.post('/api/playtest/end', { data: at })).ok()).toBe(true);
  }
  await page.goto(`/?project=${PROJECT}&playtests`);
  const rows = page.locator('.playtest-table tbody tr');
  await expect(rows.nth(1)).toBeVisible();
  const before = await rows.count();
  expect(before).toBeGreaterThanOrEqual(2);

  // From its own page: asked first, then back to the list without it.
  await page.locator('.playtest-open').first().click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this playtest?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Playtests' })).toBeVisible();
  await expect(rows).toHaveCount(before - 1);

  // From the list.
  await rows
    .first()
    .getByRole('button', { name: /^Delete the playtest from/ })
    .click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows).toHaveCount(before - 2);
});
