import { expect, test, type Page } from '@playwright/test';
import { agree, answer, libraryFile } from './helpers.js';

/** Makes a new project from the table menu, from the starter or empty, and opens it. */
async function newProject(page: Page, name: string, start: 'starter' | 'empty') {
  await page.goto('/?project=harvest-moon');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  await page.getByRole('combobox', { name: 'Table' }).selectOption({ label: 'New project…' });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Start from').selectOption(start);
  await answer(page, name, 'Create');
  await page.waitForURL(new RegExp(`project=${name.toLowerCase()}`));
}

test('a project can start empty', async ({ page }) => {
  await newProject(page, 'Blank', 'empty');
  await page.goto('/?project=blank&design&files');
  await expect(page.getByRole('navigation', { name: 'Project file list' })).toContainText(
    'None yet',
  );
  expect(await libraryFile(page, 'blank', 'inventory.yaml')).toContain('components: []');
  // The designer opens on a project with no components, ready to make the first.
  await page.getByRole('button', { name: 'Components', exact: true }).click();
  await page.getByRole('button', { name: 'New component' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test("a starter project's setup is edited, renamed and deleted on the Project page", async ({
  page,
}) => {
  await newProject(page, 'Clearing', 'starter');
  await page.goto('/?project=clearing&design&files');
  const list = page.getByRole('navigation', { name: 'Project file list' });
  const main = page.getByRole('main', { name: 'Project files' });
  await list.getByRole('button', { name: /^Start/ }).click();
  await expect(main.getByRole('heading', { name: 'Start' })).toBeVisible();
  await expect(list.getByRole('button', { name: /^Start/ })).toContainText('Default');

  // A change that breaks the project is not saved, and says why.
  const text = main.getByRole('textbox', { name: 'YAML of setups/start.yaml' });
  await expect(text).toHaveValue(/kind: setup/);
  await expect(text).toBeEditable();
  const yaml = await text.inputValue();
  await text.fill(yaml.replace('deck: cards', 'deck: nope'));
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByRole('alert')).toContainText('Unknown deck "nope"');
  await main.getByRole('button', { name: 'Undo changes' }).click();
  await expect(text).toHaveValue(yaml);

  // A comment typed in is saved as typed.
  await text.fill(`${yaml}# Deal two more once the rules say so.\n`);
  await main.getByRole('button', { name: 'Save' }).click();
  await expect(main.getByRole('status')).toContainText('Saved');
  await expect
    .poll(() => libraryFile(page, 'clearing', 'setups/start.yaml'))
    .toContain('# Deal two more once the rules say so.');

  await list.getByRole('button', { name: 'Actions for Start' }).click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  await answer(page, 'Opening', 'Rename');
  await expect(main.getByRole('heading', { name: 'Opening' })).toBeVisible();

  await list.getByRole('button', { name: 'Actions for Opening' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await agree(page, 'Delete');
  await expect(list).toContainText('None yet');
  await expect(main.getByRole('heading', { name: 'trayful.yaml' })).toBeVisible();
  expect(await libraryFile(page, 'clearing', 'trayful.yaml')).not.toContain('setup:');
  await page.screenshot({ path: 'test-results/project-page.png' });
});

test('a card a setup deals is taken out of the box and the setup together', async ({ page }) => {
  await newProject(page, 'Emptied', 'starter');
  await page.goto('/?project=emptied&design&tray&type=card');
  const tray = page.getByRole('main', { name: 'Inventory' });
  await tray.getByRole('button', { name: 'Actions for entry 1' }).click();
  await page.getByRole('menuitem', { name: /Remove/ }).click();
  await expect(tray.locator('.ui-header')).toContainText('The setup "Start" uses');
  await tray.getByRole('button', { name: 'Take it out of that setup too' }).click();
  await expect(tray.getByRole('status')).toContainText('Saved');
  await expect(tray.locator('.ui-header-title')).toContainText('0 in the box');
  const setup = await libraryFile(page, 'emptied', 'setups/start.yaml');
  expect(setup).not.toContain('from: cards');
  expect(setup).toContain('place: token');
});
