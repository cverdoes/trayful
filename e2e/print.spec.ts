import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { agent, openTable } from './helpers.js';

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

test('the print page exports a picture of each chosen design in a ZIP', async ({ page }) => {
  await page.goto('/?project=harvest-moon&print&only=action-card,coins&dpi=150');
  await page.getByRole('button', { name: 'Export images…' }).click();
  await expect(page.getByText('11 pictures in a ZIP file')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('harvest-moon-images.zip');
  const names = [...zipFiles(await readFile(await file.path())).keys()];
  // Five action card designs share one back; coins are one-sided.
  expect(names).toContain('action-card/action-card.harvest-front.png');
  expect(names).toContain('action-card/back.png');
  expect(names).toContain('coins/coins.png');
  expect(names).toHaveLength(7);
});

test('the print page exports the chosen cards as Tabletop Simulator deck sheets', async ({
  page,
}) => {
  await page.goto('/?project=harvest-moon&print&only=action-card');
  await page.getByRole('button', { name: 'Export deck sheets…' }).click();
  await expect(
    page.getByText('10 cards of the chosen components in 1 deck, on 1 sheet'),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('harvest-moon-deck-sheets.zip');
  const files = zipFiles(await readFile(await file.path()));
  expect([...files.keys()]).toEqual(['actions.png', 'actions-back.png', 'Tabletop Simulator.txt']);
  // Ten cards and the hidden one, 10 across and 2 down, each cell as large as 4096 pixels allow.
  expect(pngSize(files.get('actions.png')!)).toEqual([4090, 1144]);
  expect(files.get('Tabletop Simulator.txt')!.toString()).toContain(
    'Width: 10\n  Height: 2\n  Number: 10',
  );
});

test('an agent exports deck sheets, drawn by the table open in the browser', async ({
  page,
  baseURL,
}) => {
  await openTable(page);
  const claude = await agent(baseURL!);
  const result = await claude.call('export_components', { kind: 'sheets', only: ['action-card'] });
  await claude.client.close();
  const text = result.content[0]!.text!;
  expect(text).toContain('Saved 3 files in exports/sheets');
  const folder = text.slice(text.indexOf('(') + 1, text.indexOf('): '));
  expect(pngSize(await readFile(path.join(folder, 'actions.png')))).toEqual([4090, 1144]);
  expect(await readFile(path.join(folder, 'Tabletop Simulator.txt'), 'utf8')).toContain(
    'Number: 10',
  );
});

/** The files in a ZIP archive whose files are stored as they are, read from its central directory. */
function zipFiles(archive: Buffer): Map<string, Buffer> {
  const end = archive.length - 22;
  const count = archive.readUInt16LE(end + 10);
  let at = archive.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const size = archive.readUInt32LE(at + 20);
    const length = archive.readUInt16LE(at + 28);
    const local = archive.readUInt32LE(at + 42);
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    files.set(
      archive.toString('utf8', at + 46, at + 46 + length),
      archive.subarray(start, start + size),
    );
    at += 46 + length;
  }
  return files;
}

/** A PNG's width and height, from its header. */
function pngSize(png: Buffer): [number, number] {
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}
