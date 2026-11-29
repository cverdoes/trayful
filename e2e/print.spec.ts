import { expect, test } from '@playwright/test';

const MM = 96 / 25.4;

test('the print page prints the chosen designs on the chosen paper', async ({ page }) => {
  await page.goto(
    '/?project=harvest-moon&print&paper=letter&copies=designs&only=action-card&sides=fronts',
  );
  const sheets = page.locator('.sheet');
  await expect(sheets.first()).toBeVisible();
  const sheet = (await sheets.first().boundingBox())!;
  expect(sheet.width).toBeCloseTo(215.9 * MM, 0);
  expect(sheet.height).toBeCloseTo(279.4 * MM, 0);
  await expect(page.locator('.sheet[data-face="down"]')).toHaveCount(0);

  // One of each action card design, and nothing else.
  const titles = await page
    .locator('.sheet-item')
    .evaluateAll((items) => items.map((i) => (i as HTMLElement).title));
  expect(titles.length).toBeGreaterThan(1);
  expect(titles.every((title) => title.startsWith('action-card.'))).toBe(true);
  expect(titles).toContain('action-card.harvest.1');
  expect(titles).not.toContain('action-card.harvest.2');

  // Cards on the same row share their cut: the second starts where the first ends.
  const [first, second] = await page.locator('.sheet-item').all();
  const a = (await first!.boundingBox())!;
  const b = (await second!.boundingBox())!;
  expect(b.x).toBeCloseTo(a.x + 63 * MM, 0);

  await page.getByLabel('Paper').selectOption({ label: 'A4' });
  await expect(page).toHaveURL(/paper=a4/);
  expect((await sheets.first().boundingBox())!.width).toBeCloseTo(210 * MM, 0);

  await page.getByLabel('Action card', { exact: true }).uncheck();
  await expect(page.getByText('Nothing is chosen to print.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeDisabled();
});

test('the print page adds bleed around each card and crop marks in the margins', async ({
  page,
}) => {
  await page.goto('/?project=harvest-moon&print&bleed=3&sides=fronts&only=action-card');
  const card = page.locator('.sheet-item').first();
  await expect(card).toBeVisible();
  // The picture is 3 mm larger on every side than the 63 × 88 mm card.
  expect((await card.boundingBox())!.width).toBeCloseTo(69 * MM, 0);
  await expect(page.locator('.sheet-marks line').first()).toBeAttached();
  await expect(page.locator('.sheet-item-outlined')).toHaveCount(0);
  await expect(page.getByLabel('Cut guides')).toHaveValue('marks');
});

test('the print page follows each sheet of fronts with its backs', async ({ page }) => {
  await page.goto('/?project=harvest-moon&print&paper=a4&orientation=portrait');
  const faces = await page
    .locator('.sheet')
    .evaluateAll((sheets) => sheets.map((s) => (s as HTMLElement).dataset.face));
  expect(faces.length % 2).toBe(0);
  expect(faces.filter((face, i) => face !== (i % 2 ? 'down' : 'up'))).toEqual([]);
});
