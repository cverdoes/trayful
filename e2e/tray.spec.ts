import { expect, test, type Locator } from '@playwright/test';
import type { Stack } from '@trayful/core';
import {
  addImage,
  agent,
  agree,
  answer,
  inspectorView,
  libraryFile,
  newComponent,
  table,
  waitSaved,
} from './helpers.js';

const PROJECT = 'workshop';

/** Adds an entry of a kind to the Tray, from its Add menu. */
async function add(tray: Locator, kind: string) {
  await tray.getByRole('button', { name: 'Add', exact: true }).click();
  await tray.getByRole('menuitem', { name: kind }).click();
}

test('a sheet of 24 terrain tiles becomes a deck in a few clicks', async ({ page, baseURL }) => {
  await page.goto(`/?project=${PROJECT}&design&assets`);
  await addImage(page, 'Terrain.png', [4, 6]);

  await page.getByRole('button', { name: 'Components' }).click();
  await newComponent(page, 'Terrain', 'Hex tile');
  const face = page.getByRole('region', { name: 'Face' });
  await face.getByLabel('Image').selectOption('terrain');
  await face.getByLabel('Shows').selectOption({ label: 'Each component picks its tile' });
  await waitSaved(page);

  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const tray = page.getByRole('main', { name: 'Inventory' });
  await add(tray, 'One of every tile');
  await waitSaved(page);
  await expect(tray).toContainText('24 variants');
  await expect(tray.locator('.ui-header-title')).toContainText('24 in the box');
  await expect
    .poll(() => libraryFile(page, PROJECT, 'inventory.yaml'))
    .toContain('  - component: terrain\n    deck: terrain\n');

  // Two more of one tile, picked from the sheet.
  await add(tray, 'Variants');
  const rows = tray.getByRole('region', { name: 'Entry 2' });
  await rows.getByLabel('tile, row 1', { exact: true }).click();
  await rows.getByRole('button', { name: 'Tile 5' }).click();
  await rows.getByLabel('copies, row 1', { exact: true }).fill('2');
  await waitSaved(page);
  await expect(tray.locator('.ui-header-title')).toContainText('26 in the box');
  await page.screenshot({ path: 'test-results/tray.png' });

  // On a new table the 24 tiles lie in one deck.
  const claude = await agent(baseURL!);
  await claude.call('open_table', { project: PROJECT, table: 'tray' });
  const deck = (await table(page, PROJECT, 'tray')).objects['deck:terrain'] as Stack;
  expect(deck.items).toHaveLength(24);
  await claude.call('open_table', { project: 'harvest-moon', table: 'table-1' });
  await claude.client.close();

  // Renaming the sheet changes the component that shows it.
  await page.getByRole('button', { name: 'Assets' }).click();
  const terrain = page.getByRole('listitem', { name: 'terrain' });
  await terrain.getByRole('button', { name: 'Actions for terrain' }).click();
  await terrain.getByRole('menuitem', { name: 'Rename' }).click();
  await answer(page, 'landscape', 'Rename');
  await expect(page.getByRole('listitem', { name: 'landscape' })).toBeVisible();
  await page.getByRole('button', { name: 'Components' }).click();
  await expect(face.getByLabel('Image')).toHaveValue('landscape');
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await expect(tray.locator('.ui-header-title')).toContainText('26 in the box');
});

test('a token in each player colour, three for each player', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Marker', 'Round token');
  await page.getByRole('region', { name: 'Face' }).getByLabel('Fill', { exact: true }).click();
  await page.getByRole('button', { name: 'Per player' }).click();
  await waitSaved(page);

  // The fill is marked as changing by player; the mark opens the variants.
  const varies = page.getByRole('region', { name: 'Face' }).locator('.design-varies').first();
  await expect(varies).toHaveText('Varies by player');
  await varies.click();
  const kit = page.getByRole('region', { name: 'Player kit' });
  const member = kit.getByLabel('Part of the player kit');
  await expect(member).toBeDisabled();
  // The player colours are the project's, marked among its colours on the Assets page.
  await kit.getByRole('button', { name: 'Player colours…' }).click();
  const colours = page.getByRole('region', { name: 'Colours' });
  const players = page.getByRole('region', { name: 'Player colours' });
  const colour = (name: string) =>
    colours.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
  await colour('blue').getByLabel('Player colour').click();
  await expect(players.getByRole('listitem')).toHaveText(['blue']);
  await colour('orange').getByLabel('Player colour').click();
  await expect(players.getByRole('listitem')).toHaveText(['blue', 'orange']);
  await page.getByRole('button', { name: 'Components' }).click();
  await member.check();
  await kit.getByLabel('Copies per player').fill('3');
  await expect
    .poll(() => libraryFile(page, PROJECT, 'inventory.yaml'))
    .toContain('  - component: marker\n    count: 3\n    kit: true\n');
  await inspectorView(page, 'Design');
  await expect(varies).toHaveText('Varies by player');

  // Out of the kit again, the markers in the box have no player, and are drawn grey.
  await inspectorView(page, 'Variants');
  await expect(member).toBeChecked();
  await member.uncheck();
  await expect(member).not.toBeChecked();
  await expect
    .poll(() => libraryFile(page, PROJECT, 'inventory.yaml'))
    .toMatch(/- component: marker\n {4}count: 3\n(?! {4}kit)/);
  await inspectorView(page, 'Design');
  await expect(varies).toHaveText('Varies by player · in no player kit, so drawn grey');
  await inspectorView(page, 'Variants');
  await member.check();
  await page.screenshot({ path: 'test-results/player-kit.png' });

  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const tray = page.getByRole('main', { name: 'Inventory' });
  await expect(tray).toContainText('Player kit');
  await expect(tray).toContainText('3 per player · 6 in the box');
  await expect(tray.locator('.ui-header-title')).toContainText('6 in the box');

  // Taking a colour out takes its markers out of the box.
  await page.getByRole('button', { name: 'Assets' }).click();
  await players.getByRole('button', { name: 'Take out orange' }).click();
  await expect(players.getByRole('listitem')).toHaveText(['blue']);
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await expect(tray.locator('.ui-header-title')).toContainText('3 in the box');
});

test("a CSV file's rows are edited in the Tray", async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&tray&type=card`);
  const tray = page.getByRole('main', { name: 'Inventory' });
  await expect(tray).toContainText('data/cards.csv');
  // The design spec renames the title field, so edit the text, which keeps its name.
  await tray.getByLabel('text, row 1', { exact: true }).fill('Wander off.');
  await waitSaved(page);
  await expect
    .poll(() => libraryFile(page, PROJECT, 'data/cards.csv'))
    .toMatch(/^\w+,text,value,count\n\w+,Wander off\.,/);

  // A column named after no field is refused, and undone.
  await tray.getByLabel('Name of column 3', { exact: true }).fill('worth');
  await expect(page.getByRole('status')).toContainText('"worth" is not a field of "card"');
  await tray.getByRole('button', { name: 'Undo' }).click();
  await waitSaved(page);
  await expect(tray.getByLabel('Name of column 3', { exact: true })).toHaveValue('value');
  await tray.getByRole('button', { name: 'Undo' }).click();
  await waitSaved(page);
  await expect
    .poll(() => libraryFile(page, PROJECT, 'data/cards.csv'))
    .not.toContain('Wander off.');
  await tray.getByRole('button', { name: 'Redo' }).click();
  await expect(tray.getByLabel('text, row 1', { exact: true })).toHaveValue('Wander off.');

  // Another file of cards, added from the computer, with the same first column.
  const [name] = (await libraryFile(page, PROJECT, 'data/cards.csv')).split(',');
  await tray.locator('input[type=file]').setInputFiles({
    name: 'More cards.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`${name},value\nRest,1\nFeast,2\n`),
  });
  await expect(tray).toContainText('data/more-cards.csv');
  await waitSaved(page);
  await expect(tray.getByLabel(`${name}, row 2`, { exact: true }).last()).toHaveValue('Feast');
});

test('a CSV file is edited like a spreadsheet', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&tray&type=card`);
  const grid = page
    .getByRole('main', { name: 'Inventory' })
    .getByRole('region', { name: 'Entry 1' });
  const cell = (name: string) => grid.getByLabel(name, { exact: true });

  // The keys move from cell to cell, and typing replaces the text of the cell arrived in.
  await cell('text, row 1').click();
  await page.keyboard.press('ArrowDown');
  await expect(cell('text, row 2')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(cell('value, row 2')).toBeFocused();
  await page.keyboard.press('Shift+Enter');
  await expect(cell('value, row 1')).toBeFocused();
  await page.keyboard.type('7');
  await expect(cell('value, row 1')).toHaveValue('7');

  // Cells copied from a spreadsheet fill the grid from the cell they are pasted in.
  const last = await grid.getByRole('rowheader').count();
  const first = await cell('Name of column 1').inputValue();
  await cell(`${first}, row ${last}`).evaluate((box) => {
    const copied = new DataTransfer();
    copied.setData('text/plain', 'Rest\tRest a turn.\t0\t1\nFeast\tEat well.\t5\t1\n');
    box.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: copied, bubbles: true, cancelable: true }),
    );
  });
  await expect(cell(`text, row ${last + 1}`)).toHaveValue('Eat well.');
  await expect(cell(`value, row ${last}`)).toHaveValue('0');
  await waitSaved(page);
  await expect
    .poll(() => libraryFile(page, PROJECT, 'data/cards.csv'))
    .toContain('Feast,Eat well.,5,1');

  // The paste is one step to undo, apart from what was typed before it.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(grid.getByRole('rowheader')).toHaveCount(last);
  await expect(cell('value, row 1')).toHaveValue('7');
});

test('designs in rows share the grid, and a field with choices is a drop-down', async ({
  page,
}) => {
  await page.goto('/?project=harvest-moon&design&tray&type=action-card');
  const tray = page.getByRole('main', { name: 'Inventory' });
  const rows = tray.getByRole('region', { name: 'Entry 1' });
  const cell = (name: string) => rows.getByLabel(name, { exact: true });

  // The keys move between the designs' cells; the field names above them are not cells.
  await cell('name, row 2').click();
  await page.keyboard.press('ArrowUp');
  await expect(cell('name, row 1')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(cell('text, row 1')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(cell('text, row 1')).toBeFocused();

  // A CSV file's column for a field with choices picks from them too.
  const suit = tray.getByRole('region', { name: 'Entry 2' }).getByLabel('suit, row 1');
  await expect(suit).toHaveValue('green');
  await suit.selectOption('red');
  await waitSaved(page);
  await expect
    .poll(() => libraryFile(page, 'harvest-moon', 'data/actions.csv'))
    .toContain('Plough,1,red,');
  await tray.getByRole('button', { name: 'Undo' }).click();
  await waitSaved(page);
  await expect(suit).toHaveValue('green');
});

test('cells are picked and copied out, pasted into designs, and columns resized', async ({
  page,
}) => {
  await page.goto('/?project=harvest-moon&design&tray&type=action-card');
  const tray = page.getByRole('main', { name: 'Inventory' });
  const rows = tray.getByRole('region', { name: 'Entry 1' });
  const cell = (name: string) => rows.getByLabel(name, { exact: true });

  // Shift with the arrows picks a block of cells, which copies out as a spreadsheet's does.
  await cell('name, row 1').click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(rows.locator('.grid-picked')).toHaveCount(4);
  const copied = await cell('name, row 1').evaluate((box) => {
    const clipboard = new DataTransfer();
    box.dispatchEvent(
      new ClipboardEvent('copy', { clipboardData: clipboard, bubbles: true, cancelable: true }),
    );
    return clipboard.getData('text/plain');
  });
  expect(copied).toBe('Harvest\tGain 2 grain.\nRaid\tSteal 1 grain from a neighbour.');

  // A click picks one cell again. Pasted there, the cells fill the second design and add a
  // third, as one step to undo.
  await cell('name, row 2').click();
  await expect(rows.locator('.grid-picked')).toHaveCount(0);
  await cell('name, row 2').evaluate((box) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/plain', 'Raid\tSteal 1 grain.\nFeast\tEat well.\n');
    box.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }),
    );
  });
  await expect(cell('text, row 2')).toHaveValue('Steal 1 grain.');
  await expect(cell('name, row 3')).toHaveValue('Feast');
  await tray.getByRole('button', { name: 'Undo' }).click();
  await expect(rows.getByRole('rowheader')).toHaveCount(2);
  await expect(cell('text, row 2')).toHaveValue('Steal 1 grain from a neighbour.');
  await waitSaved(page);

  // A column's edge drags it wider, and a double-click fits it to its texts again.
  const header = rows.getByRole('columnheader', { name: 'name' });
  const before = (await header.boundingBox())!.width;
  const edge = (await rows.getByRole('separator', { name: 'Resize column name' }).boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 80, edge.y + edge.height / 2, { steps: 4 });
  await page.mouse.up();
  const width = async () => (await header.boundingBox())!.width;
  await expect.poll(width).toBeCloseTo(before + 80, -1);
  await rows.getByRole('separator', { name: 'Resize column name' }).dblclick();
  await expect.poll(width).toBeLessThan(before + 20);
});

test('designs move between the inventory and a CSV file', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&tray`);
  await page.getByRole('button', { name: /^Token/ }).click();
  const tray = page.getByRole('main', { name: 'Inventory' });
  const inTheBox = tray.locator('.ui-header-title p');
  await expect(tray.getByRole('heading', { name: 'Token', level: 2 })).toBeVisible();
  const inBox = await inTheBox.textContent();

  // A new entry is one design; a second row keeps both in the inventory.
  await add(tray, 'Variants');
  const entry = tray.getByRole('region').last();
  await entry.getByLabel('color, row 1', { exact: true }).selectOption('blue');
  await waitSaved(page);
  await expect.poll(() => libraryFile(page, PROJECT, 'inventory.yaml')).toContain('color: blue');
  await entry.getByRole('button', { name: 'Add row' }).click();
  await entry.getByLabel('color, row 2', { exact: true }).selectOption('orange');
  await entry.getByLabel('copies, row 2', { exact: true }).fill('2');
  await waitSaved(page);
  await expect(inTheBox).not.toHaveText(inBox!);
  const typed = await inTheBox.textContent();

  // The designs move to a file of their own, and back, with the same pieces in the box.
  await entry.getByRole('button', { name: /^Actions for entry/ }).click();
  await entry.getByRole('menuitem', { name: 'Move to CSV' }).click();
  await expect(entry).toContainText('.csv');
  await waitSaved(page);
  const [file] = /data\/[\w-]+\.csv/.exec((await entry.textContent()) ?? '') ?? [];
  expect(await libraryFile(page, PROJECT, file!)).toBe('color,count\nblue,\norange,2\n');
  await expect(inTheBox).toHaveText(typed!);
  await entry.getByRole('button', { name: /^Actions for entry/ }).click();
  // The arrow keys move through the menu, and Enter picks.
  await expect(entry.getByRole('menuitem', { name: 'Move to inventory.yaml' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(entry.getByRole('menuitem', { name: 'Remove' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await waitSaved(page);
  await expect(entry.getByLabel('copies, row 2', { exact: true })).toHaveValue('2');
  await expect.poll(() => libraryFile(page, PROJECT, 'inventory.yaml')).toContain('count: 2');
  await expect(inTheBox).toHaveText(typed!);
});

test("the component list's menu duplicates the component shown", async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&tray`);
  const list = page.getByRole('navigation', { name: 'Component list' });
  await list.getByRole('button', { name: /^Token/ }).click();
  const before = await list.getByRole('listitem').count();
  await list.getByRole('button', { name: 'Actions for Token' }).click();
  await list.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(before + 1);

  // Escape closes a menu and gives the focus back to its button.
  const actions = list.getByRole('button', { name: /^Actions for/ });
  await actions.click();
  await expect(list.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list.getByRole('menu')).toBeHidden();
  await expect(actions).toBeFocused();
});

test('the components page shows every shared component', async ({ page }) => {
  await page.goto('/?ui');
  await expect(page.getByRole('heading', { name: 'Trayful components' })).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /^Not now/ })).toBeDisabled();
  await page.getByRole('menuitem', { name: /^Designs/ }).click();
  await expect(page.getByRole('menu')).toBeHidden();

  // A dialog holds the focus, starts in its text box, and closes on Escape or an answer.
  await page.getByRole('button', { name: 'Ask for a name' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename "terrain"' });
  await expect(dialog.getByRole('textbox', { name: 'New name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status', { name: 'Answer' })).toHaveText('Backed out');
  await page.getByRole('button', { name: 'Ask to remove' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeFocused();
  await agree(page, 'Remove');
  await expect(page.getByRole('status', { name: 'Answer' })).toHaveText('Yes');
});
