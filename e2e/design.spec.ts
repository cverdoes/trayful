import { expect, test } from '@playwright/test';
import {
  addDropArea,
  agent,
  answer,
  clickOnFront,
  dragOnFront,
  inspectorView,
  libraryFile,
  newComponent,
  onFront,
  savedType,
  waitSaved,
} from './helpers.js';

const PROJECT = 'workshop';

test('a person builds a card type in the designer and deals it onto the table', async ({
  page,
  baseURL,
}) => {
  await page.goto(`/?project=${PROJECT}`);
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Design' }).click();
  await expect(page.getByRole('navigation', { name: 'Component list' })).toBeVisible();

  await newComponent(page, 'Season card', 'Poker card');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspectorView(page, 'Variants');
  await inspector.getByRole('button', { name: 'Add field' }).click();
  const fieldName = inspector.locator('.design-field').getByLabel('Name');
  await fieldName.fill('title');
  await fieldName.press('Enter');
  await inspectorView(page, 'Design');

  await inspector
    .getByRole('region', { name: 'Face' })
    .getByRole('button', { name: /^Drawing/ })
    .click();
  await inspector.getByRole('button', { name: 'Add layer' }).click();
  await inspector.getByRole('menuitem', { name: 'Text' }).click();
  await inspector.getByLabel('Text', { exact: true }).fill('{{title}}');
  await waitSaved(page);

  const file = 'library/cards.yaml';
  await expect.poll(() => libraryFile(page, PROJECT, file)).toContain("text: '{{title}}'");
  const written = await libraryFile(page, PROJECT, file);
  // Written the way a person would: fields before the faces, short lists inline.
  expect(written).toContain('  - id: season-card\n    name: Season card\n');
  expect(written).toContain('size: [63, 88]');
  expect(written.indexOf('fields:')).toBeLessThan(
    written.indexOf('face:', written.indexOf('season-card')),
  );

  // The YAML pane shows the same type, and what is typed there is saved, comments too.
  await page.getByRole('button', { name: 'Edit YAML' }).click();
  const pane = page.getByLabel('YAML');
  await expect(pane).toHaveValue(/title: string/);
  const typed = (await pane.inputValue()).replace(
    'name: Season card',
    '# One for each season\nname: Season card',
  );
  await pane.fill(typed);
  await waitSaved(page);
  await expect
    .poll(() => libraryFile(page, PROJECT, file))
    .toContain('    # One for each season\n    name: Season card\n');

  // Components of the new type appear on the table.
  const claude = await agent(baseURL!);
  await claude.call('open_table', { project: PROJECT, table: 'table-1' });
  await claude.call('set_inventory', {
    type: 'season-card',
    entries: [{ deck: 'seasons', items: [{ title: 'Thaw' }, { title: 'Frost' }] }],
  });
  // The other tests play on the example's table.
  await claude.call('open_table', { project: 'harvest-moon', table: 'table-1' });
  await claude.client.close();
  await page
    .getByRole('group', { name: 'Mode' })
    .getByRole('button', { name: 'Play', exact: true })
    .click();
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');
  // The table arrives a moment after the connection does, so it may not be there at first.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(
          (window.__trayful!.store.getState() as unknown as { table?: { objects: object } }).table
            ?.objects ?? {},
        ),
      ),
    )
    .toContain('deck:seasons');
});

test('a person lays out a board by dragging: a layer, a grid of drop spots and a track', async ({
  page,
}) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Farm board', 'Board');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });

  // A text layer, dragged from where it starts (5, 5) and snapped to the grid.
  await inspector
    .getByRole('region', { name: 'Face' })
    .getByRole('button', { name: /^Drawing/ })
    .click();
  await inspector.getByRole('button', { name: 'Add layer' }).click();
  await inspector.getByRole('menuitem', { name: 'Text' }).click();
  await dragOnFront(page, [8, 8], [101, 52]);
  await expect
    .poll(async () => (await savedType(page, 'farm-board'))?.face?.layers?.[0])
    .toMatchObject({ at: [100, 50] });

  // A grid: spot 0 moves it, the handle halfway to spot 3 sets the spacing, and the one
  // past the last spot the columns and rows.
  await addDropArea(page, 'Grid');
  await dragOnFront(page, [140, 140], [60, 60]);
  await dragOnFront(page, [70, 70], [85, 85]);
  await dragOnFront(page, [147.5, 147.5], [247.5, 147.5]);
  // A track: each click adds the next spot.
  await addDropArea(page, 'Points');
  await dragOnFront(page, [150, 150], [30, 270]);
  await clickOnFront(page, [60, 270]);
  await clickOnFront(page, [90, 270]);
  await waitSaved(page);

  await expect
    .poll(async () => (await savedType(page, 'farm-board'))?.container)
    .toEqual([
      { id: 'grid-1', grid: { origin: [60, 60], cols: 4, rows: 2, cell: 50 } },
      {
        id: 'points-1',
        points: [
          [30, 270],
          [60, 270],
          [90, 270],
        ],
      },
    ]);

  // One undo takes the last spot back off.
  await page.getByRole('button', { name: 'Undo' }).click();
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'farm-board'))?.container)
    .toContainEqual({
      id: 'points-1',
      points: [
        [30, 270],
        [60, 270],
      ],
    });
});

test('a shape layer rounds its corners, and keeps its place when it becomes a circle', async ({
  page,
}) => {
  await page.goto(`/?project=${PROJECT}&design`);
  await newComponent(page, 'Rounded tile', 'Poker card');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspector
    .getByRole('region', { name: 'Face' })
    .getByRole('button', { name: /^Drawing/ })
    .click();
  await inspector.getByRole('button', { name: 'Add layer' }).click();
  await inspector.getByRole('menuitem', { name: 'Shape' }).click();
  const layer = async () => (await savedType(page, 'rounded-tile'))?.face?.layers?.[0];

  await inspector.getByLabel('Corner (mm)').fill('4');
  await expect.poll(layer).toMatchObject({ shape: 'rect', corner: 4 });

  // A circle has a radius, no corners; given one, it is drawn around the old box's middle.
  await inspector.getByLabel('Shape').selectOption('circle');
  await expect(inspector.getByLabel('Corner (mm)')).toHaveCount(0);
  await inspector.getByLabel('Radius (mm)').fill('8');
  await expect.poll(layer).toEqual({ shape: 'circle', at: [15, 10], fill: '#cccccc', r: 8 });
});

test('renaming a type or a field changes every file that uses it', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&type=token`);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByLabel('Id')).toHaveValue('token');
  await inspector.getByRole('button', { name: 'Rename…' }).click();
  await answer(page, 'coin', 'Rename');
  await expect(inspector.getByLabel('Id')).toHaveValue('coin');
  expect(await libraryFile(page, PROJECT, 'library/pieces.yaml')).toContain('- id: coin');
  expect(await libraryFile(page, PROJECT, 'inventory.yaml')).toContain('- component: coin');
  expect(await libraryFile(page, PROJECT, 'setups/start.yaml')).toContain('- place: coin');

  // A field the cards' spreadsheet fills: its column is renamed too.
  await page
    .getByRole('navigation', { name: 'Component list' })
    .getByRole('button', { name: /^Card/ })
    .click();
  await inspectorView(page, 'Variants');
  const title = inspector.locator('.design-field').first().getByLabel('Name');
  await expect(title).toHaveValue('title');
  await title.fill('heading');
  await title.press('Enter');
  await expect(inspector.locator('.design-field').first().getByLabel('Name')).toHaveValue(
    'heading',
  );
  // The name box shows what was typed straight away; the files change once the server is done.
  await expect
    .poll(() => libraryFile(page, PROJECT, 'data/cards.csv'))
    .toMatch(/^heading,text,value,count/);
  expect(await libraryFile(page, PROJECT, 'library/cards.yaml')).toContain("text: '{{heading}}'");
});

test('a field becomes a choice list, typed one choice after another', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}`);
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Design' }).click();
  await newComponent(page, 'Weather card', 'Poker card');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspectorView(page, 'Variants');
  await inspector.getByRole('button', { name: 'Add field' }).click();
  const field = inspector.locator('.design-field');
  await field.getByLabel('Name').fill('weather');
  await field.getByLabel('Name').press('Enter');
  const kind = field.getByLabel('Kind');
  await expect(kind.locator('option')).toHaveText(['Text', 'Colour', 'Image', 'Choice list']);
  await kind.selectOption({ label: 'Choice list' });
  // Typed key by key, as a person types: the comma and the space stay.
  const choices = field.getByLabel('Choices');
  await choices.pressSequentially('sun, light rain');
  await expect(choices).toHaveValue('sun, light rain');
  await field.getByLabel('Default').selectOption('light rain');
  await waitSaved(page);
  await expect
    .poll(async () => (await savedType(page, 'weather-card'))?.fields?.weather)
    .toEqual({ enum: ['sun', 'light rain'], default: 'light rain', optional: true });
});

test('an image dropped on a face is saved with the project and covers it', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}&design&type=card`);
  await expect(page.getByRole('complementary', { name: 'Inspector' }).getByLabel('Id')).toHaveValue(
    'card',
  );
  const at = await onFront(page, [30, 40]);
  // A one-pixel PNG, dropped as a file from the desktop would be.
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const drop = await page.evaluateHandle((png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'Moon Art.png', { type: 'image/png' }));
    return transfer;
  }, png);
  await page
    .getByTestId('design-canvas')
    .dispatchEvent('drop', { dataTransfer: drop, clientX: at.x, clientY: at.y });
  await waitSaved(page);
  await expect.poll(async () => (await savedType(page, 'card'))?.face?.image).toBe('moon-art');
  expect(await libraryFile(page, PROJECT, 'assets/moon-art.png')).toBeTruthy();
  expect(await libraryFile(page, PROJECT, 'assets.yaml')).toContain(
    'moon-art: assets/moon-art.png',
  );
});
