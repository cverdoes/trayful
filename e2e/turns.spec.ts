import { expect, test, type Page } from '@playwright/test';
import { drag, freshTable, inviteGuest, openTable, table } from './helpers.js';

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!));

/** The chip that says whose turn it is. */
const chip = (page: Page) => page.locator('.turn-chip');

/** The host starts recording a playtest, then taking turns, as only a recording offers. */
async function takeTurns(page: Page) {
  await expect(page.getByRole('button', { name: 'Take turns' })).toHaveCount(0);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Start playtest' }).click();
  await page.getByRole('button', { name: 'Take turns' }).click();
}

/** The host picks an action from the Recording menu. */
async function recording(page: Page, action: string) {
  await page
    .locator('.playtest-chip')
    .getByRole('button', { name: /Recording/ })
    .click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('players pass turns round the table, and anyone can still move', async ({ page, browser }) => {
  await openTable(page);
  const { context, guest: bob } = await inviteGuest(page, browser, 'Bob');
  await expect(chip(page)).toHaveCount(0);

  // The host records a playtest and takes turns; nobody sits, so they go round the people here.
  await takeTurns(page);
  await expect(chip(page)).toContainText('Round 1 · Your turn');
  await expect(chip(bob)).toContainText(/Round 1 · /);
  await expect(bob.getByRole('button', { name: 'End turn' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/turns-chip.png' });

  // Ending the turn passes it to Bob, who sees his own End turn button.
  await page.getByRole('button', { name: 'End turn' }).click();
  await expect(chip(bob)).toContainText('Round 1 · Your turn');
  await expect(chip(page)).toContainText('Round 1 · Bob');
  await bob.screenshot({ path: 'test-results/turns-guest.png' });

  // It is Bob's turn, but the host can still move: turns never stop anyone.
  const worker = (await table(page)).objects['worker.red.1']!.pos;
  await drag(page, worker, [worker[0] + 40, worker[1]]);
  await expect
    .poll(async () => (await table(page)).objects['worker.red.1']!.pos)
    .not.toEqual(worker);
  // Undo takes back the move, then the end of the turn.
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(chip(page)).toContainText('Round 1 · Your turn');
  await page.getByRole('button', { name: 'End turn' }).click();
  await bob.getByRole('button', { name: 'End turn' }).click();
  // The agent, at the table since it set it up, is next; anyone can end a turn for it.
  await expect(chip(page)).toContainText('Round 1 · Claude');
  await page.getByRole('button', { name: /Round 1/ }).click();
  await page.getByRole('menuitem', { name: /End turn/ }).click();
  await expect(chip(page)).toContainText('Round 2 · Your turn');
  expect((await table(page)).turn).toMatchObject({ round: 2 });

  // The chip is a menu anyone can use, such as to make it everyone's turn.
  await bob.getByRole('button', { name: /Round 2/ }).click();
  await bob.getByRole('menuitem', { name: "Make it everyone's turn" }).click();
  await expect(chip(page)).toContainText('Round 2 · Everyone');
  await page.getByRole('button', { name: /Round 2/ }).click();
  await page.screenshot({ path: 'test-results/turns-menu.png' });
  await page.keyboard.press('Escape');

  // Throwing the recording away stops turns too; the table is freeform again.
  await recording(page, 'End playtest…');
  const end = page.getByRole('dialog', { name: 'End this playtest?' });
  await expect(end).toContainText('2 rounds, ');
  await page.screenshot({ path: 'test-results/turns-end-dialog.png' });
  await end.getByRole('button', { name: 'Discard' }).click();
  await expect(chip(page)).toHaveCount(0);
  await expect(chip(bob)).toHaveCount(0);
  await expect(page.locator('.playtest-chip')).toHaveCount(0);
  await context.close();
});

test('the seat of the player whose turn it is gets a ring', async ({ page, baseURL }) => {
  await freshTable(baseURL!, '2-player-farms');
  await openTable(page);
  const chips = page.getByRole('navigation', { name: 'Surfaces' });
  await chips.getByRole('button', { name: 'Change Red farm' }).click();
  await page.getByRole('menuitem', { name: 'Sit here' }).click();
  await takeTurns(page);
  await expect(page.locator('.surface-tile.turn')).toHaveAttribute('data-surface', 'red');
  await page.screenshot({ path: 'test-results/turns-seat.png' });

  // Ending the playtest stops turns.
  await recording(page, 'End playtest…');
  // Keep recording backs out, and turns go on.
  await page.getByRole('button', { name: 'Keep recording' }).click();
  await expect(page.locator('.surface-tile.turn')).toHaveCount(1);
  await recording(page, 'End playtest…');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(chip(page)).toHaveCount(0);
  await expect(page.locator('.surface-tile.turn')).toHaveCount(0);
});
