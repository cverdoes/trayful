import { expect, test } from '@playwright/test';
import {
  addDropArea,
  addImage,
  agent,
  clickOnFront,
  libraryFile,
  newComponent,
  savedType,
  waitSaved,
} from './helpers.js';

const PROJECT = 'workshop';

test('a card, a hex tile, a die and a counter are made without touching YAML', async ({ page }) => {
  // Images first: a strip of die faces and a sheet of hexes, each cut into tiles.
  await page.goto(`/?project=${PROJECT}&design&assets`);
  await addImage(page, 'Die faces.png', [1, 6]);
  await addImage(page, 'Hexes.png', [2, 2]);
  await expect
    .poll(() => libraryFile(page, PROJECT, 'assets.yaml'))
    .toContain('die-faces: { file: assets/die-faces.png, cols: 6 }');

  await page.getByRole('button', { name: 'Components' }).click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const face = inspector.getByRole('region', { name: 'Face' });

  // A card with text on its face.
  await newComponent(page, 'Storm card', 'Poker card');
  await face.getByRole('button', { name: /^Drawing/ }).click();
  await inspector.getByRole('button', { name: 'Add layer' }).click();
  await inspector.getByRole('menuitem', { name: 'Text' }).click();
  await inspector.getByLabel('Text', { exact: true }).fill('Storm');
  await waitSaved(page);
  await expect
    .poll(async () => JSON.stringify((await savedType(page, 'storm-card'))?.face))
    .toContain('Storm');

  // A hex tile, each showing the tile of the sheet the inventory gives it.
  await newComponent(page, 'Land', 'Hex tile');
  await face.getByLabel('Image').selectOption('hexes');
  await face.getByLabel('Shows').selectOption({ label: 'Each component picks its tile' });
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'land'))?.face?.image)
    .toEqual({ asset: 'hexes', tile: 'instance' });

  // A die showing the tile of the strip that matches its value.
  await newComponent(page, 'Weather die', 'Six-sided die');
  await face.getByLabel('Image').selectOption('die-faces');
  await expect(face.getByLabel('Shows')).toHaveValue('value');
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'weather-die'))?.face?.image)
    .toEqual({ asset: 'die-faces', tile: 'value' });

  // A counter from 0 to 20.
  await newComponent(page, 'Score', 'Counter');
  const values = inspector.getByRole('region', { name: 'Values' });
  await values.getByRole('textbox', { name: 'max' }).fill('20');
  await values.getByRole('textbox', { name: 'max' }).press('Enter');
  await waitSaved(page);
  await expect
    .poll(async () => savedType(page, 'score'))
    .toMatchObject({ is: 'counter', values: { range: [0, 20] } });
});

test('what a component stacks with is picked from the other components', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Penny', 'Round token');
  const behaviour = page.getByRole('region', { name: 'Behaviour' });
  await behaviour.getByLabel('Stackable').check();
  const partners = behaviour.getByLabel('Stacks with');
  // A few letters of a name are enough when only one component starts so.
  await partners.fill('tok');
  await partners.press('Enter');
  await partners.fill('Card');
  await partners.press('Enter');
  await expect(behaviour.locator('.picker-chip')).toHaveText(['Token', 'Card']);
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'penny'))?.stackable)
    .toEqual({ with: ['token', 'card'] });

  await behaviour.getByRole('button', { name: 'Remove Token' }).click();
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'penny'))?.stackable)
    .toEqual({ with: ['card'] });
});

test('inspector sections fold away and stay folded from one component to the next', async ({
  page,
}) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Pebble', 'Round token');
  const face = page.getByRole('region', { name: 'Face' });
  await expect(face.getByLabel('Fill', { exact: true })).toBeVisible();
  // Folded from the keyboard as well as by a click.
  await face.locator('summary').first().focus();
  await page.keyboard.press('Enter');
  await expect(face.getByLabel('Fill', { exact: true })).toBeHidden();

  await newComponent(page, 'Shell', 'Round token');
  await expect(face.getByLabel('Fill', { exact: true })).toBeHidden();
  await face.getByText('Face', { exact: true }).click();
  await expect(face.getByLabel('Fill', { exact: true })).toBeVisible();
});

test('a component changes kind through a dialog, and a drop area is removed from its list', async ({
  page,
}) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Garden', 'Board');
  await addDropArea(page, 'Area');
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'garden'))?.container).toBeTruthy();

  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspector
    .getByRole('region', { name: 'Drop areas' })
    .getByRole('button', { name: /^Remove / })
    .click();
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'garden'))?.container).toBeUndefined();

  await inspector.getByRole('button', { name: 'Back', exact: true }).click();
  await inspector.getByRole('button', { name: 'Change kind' }).click();
  await page
    .getByRole('dialog', { name: 'Change what "Garden" is' })
    .getByRole('button', { name: /^Zone\b/ })
    .click();
  await expect(inspector.getByRole('region', { name: 'Basics' })).toContainText('Zone');
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'garden'))?.is).toBe('zone');
});

test('a colour is picked from the project colours, or typed in', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Tile', 'Square tile');
  const face = page.getByRole('complementary', { name: 'Inspector' }).getByRole('region', {
    name: 'Face',
  });

  await face.getByRole('button', { name: 'Fill', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Pick a colour' });
  await picker.getByRole('button', { name: 'orange' }).click();
  await expect(picker).toBeHidden();
  await expect(face.getByRole('button', { name: 'Fill', exact: true })).toContainText('orange');
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'tile'))?.face?.fill).toBe('orange');

  await face.getByRole('button', { name: 'Fill', exact: true }).click();
  await picker.getByLabel('Colour value').fill('#123456');
  await picker.getByLabel('Colour value').press('Enter');
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'tile'))?.face?.fill).toBe('#123456');

  // The picker leads to the Assets page, where colours get their names.
  await face.getByRole('button', { name: 'Fill', exact: true }).click();
  await picker.getByRole('button', { name: 'Name a colour on Assets' }).click();
  await expect(page).toHaveURL(/[?&]assets/);
  await expect(page.getByRole('button', { name: 'Assets', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('labels from older files show on the Drawing page and become text layers in one tap', async ({
  page,
  baseURL,
}) => {
  // An older file's card: a label over a band of colour.
  const claude = await agent(baseURL!);
  await claude.call('open_table', { project: PROJECT, table: 'design' });
  await claude.call('upsert_type', {
    definition: {
      id: 'notice',
      name: 'Notice',
      size: [63, 88],
      is: 'piece',
      face: {
        fill: '#ffffff',
        layers: [{ shape: 'rect', at: [0, 0], size: [63, 14], fill: '#cccccc' }],
        labels: [{ text: 'Notice', at: [8, 7], font: { size: 14 } }],
      },
    },
  });
  await claude.client.close();
  await page.goto(`/?project=${PROJECT}&design&type=notice`);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const face = inspector.getByRole('region', { name: 'Face' });
  const drawing = inspector.getByRole('region', { name: 'Drawing' });
  await expect(inspector.getByLabel('Id')).toHaveValue('notice');

  // Picking the label on the canvas opens the Drawing page with it selected.
  await clickOnFront(page, [9, 8]);
  await expect(drawing.getByLabel('Text', { exact: true })).toHaveValue('Notice');
  await expect(drawing.getByRole('list', { name: 'Layers' }).getByRole('listitem')).toHaveCount(2);

  // One tap makes it a text layer, still on top.
  await drawing.getByRole('button', { name: 'Make labels text layers' }).click();
  await expect(drawing.getByRole('button', { name: 'Make labels text layers' })).toBeHidden();
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'notice'))?.face?.labels).toBeUndefined();
  expect((await savedType(page, 'notice'))?.face?.layers?.at(-1)).toMatchObject({
    text: 'Notice',
    at: [8, 7],
  });

  // Back, or Escape, goes to the main page, which counts both layers.
  await drawing.getByRole('button', { name: 'Back', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(drawing).toBeHidden();
  await expect(face.getByRole('button', { name: /^Drawing/ })).toContainText('2');
});
