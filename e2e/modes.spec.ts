import { expect, test, type Page } from '@playwright/test';
import { libraryFile } from './helpers.js';

const PROJECT = 'workshop';

interface Viewport {
  x: number;
  y: number;
  scale: number;
}

/** The store's state, as far as these tests read it. */
interface Seen {
  table?: { objects: Record<string, unknown> };
  selection: string[];
  viewports: Record<string, Viewport>;
}

/** The parts of the app's store these tests use. */
interface Store {
  getState(): Seen & { select(ids: string[]): void };
  setState(change: (s: Seen) => Partial<Seen>): void;
}

function modeButton(page: Page, name: 'Design' | 'Play') {
  return page.getByRole('group', { name: 'Mode' }).getByRole('button', { name, exact: true });
}

function seen(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const { table, selection, viewports } = window.__trayful!.store.getState() as unknown as Seen;
    return { table, selection, viewports };
  });
}

/** Marks this page, so a reload would show: the mark is gone after one. */
async function markPage(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { notReloaded: boolean }).notReloaded = true;
  });
}

function stillMarked(page: Page) {
  return page.evaluate(() => (window as unknown as { notReloaded?: boolean }).notReloaded);
}

test('the host switches between play and design without a reload, and finds both as they were', async ({
  page,
}) => {
  await page.goto(`/?project=${PROJECT}`);
  await expect
    .poll(async () => Object.keys((await seen(page)).table?.objects ?? {}))
    .toContain('deck:cards');
  await markPage(page);
  // A view of the table the host zoomed to, and the deck picked.
  const zoomed: Viewport = { x: 120, y: 90, scale: 0.75 };
  await page.evaluate((zoomed) => {
    const store = window.__trayful!.store as unknown as Store;
    store.setState((s) => ({ viewports: { ...s.viewports, centre: zoomed } }));
    store.getState().select(['deck:cards']);
  }, zoomed);

  // Design opens on the component of the piece picked, with the switch where it was.
  const onTable = await modeButton(page, 'Design').boundingBox();
  await modeButton(page, 'Design').click();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByLabel('Id')).toHaveValue('card');
  expect(await modeButton(page, 'Design').boundingBox()).toEqual(onTable);
  await expect(page).toHaveURL(/[?&]design(&|=|$)/);
  await expect(page).toHaveURL(/type=card/);

  // An edit is saved even when the host switches straight after it.
  await inspector.getByLabel('Name', { exact: true }).first().fill('Quick card');
  await modeButton(page, 'Play').click();
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
  await expect
    .poll(() => libraryFile(page, PROJECT, 'library/cards.yaml'))
    .toContain('name: Quick card');
  expect((await seen(page)).viewports.centre).toEqual(zoomed);

  // Back and Forward switch too.
  await page.goBack();
  await expect(inspector.getByLabel('Id')).toHaveValue('card');
  await page.goForward();
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();

  // Trying the component on the table picks its pieces there.
  await page.evaluate(() => {
    (window.__trayful!.store as unknown as Store).getState().select([]);
  });
  await modeButton(page, 'Design').click();
  await page.getByRole('button', { name: 'Try it on the table' }).click();
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
  await expect.poll(async () => (await seen(page)).selection).toContain('deck:cards');
  expect(await stillMarked(page)).toBe(true);
});

test('M switches modes, but is only a letter while the host types', async ({ page }) => {
  await page.goto(`/?project=${PROJECT}`);
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
  await page.keyboard.press('m');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByLabel('Id')).toBeVisible();

  // Typed into a box, M stays a letter.
  const name = inspector.getByLabel('Name', { exact: true }).first();
  const before = await name.inputValue();
  await name.fill('');
  await name.pressSequentially('Mm');
  await expect(name).toHaveValue('Mm');
  await expect(inspector).toBeVisible();
  // The other tests find the component under its own name.
  await name.fill(before);

  await name.blur();
  await page.keyboard.press('m');
  await expect(page.getByRole('group', { name: 'Selected pieces' })).toBeVisible();
});
