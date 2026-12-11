import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Stack } from '@trayful/core';
import { agent, DECK, freshTable, openTable, table } from './helpers.js';

test.beforeEach(async ({ baseURL }) => freshTable(baseURL!, false));

test('an agent deals and plays a round while a person watches', async ({ page, baseURL }) => {
  await openTable(page);
  const claude = await agent(baseURL!);

  const overview = await claude.call('describe_table');
  expect(overview.content[0]!.text).toContain('deck:actions: 10 ×');

  // Shuffle and deal two hands of three, face up, below the components.
  await claude.call('shuffle', { id: DECK });
  await claude.call('deal', {
    from: DECK,
    to: [
      [100, 500],
      [300, 500],
    ],
    count: 3,
    face: 'up',
  });
  await expect(page.locator('.activity')).toContainText('dealt 6 cards');

  // The person's browser shows the same table: two piles of three and a smaller deck.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(
            (window.__trayful!.store.getState() as unknown as { table: { objects: object } }).table
              .objects,
          ).filter((id) => id.startsWith('stack:')).length,
      ),
    )
    .toBe(2);
  expect(((await table(page)).objects[DECK] as Stack).items).toHaveLength(4);

  // Play a card from the first hand to the middle of the table.
  const [hand] = JSON.parse(
    (await claude.call('query_objects', { region: [50, 450, 100, 100] })).content[0]!.text!,
  ) as { id: string }[];
  await claude.call('draw', { from: hand!.id, to: [200, 650] });

  // The agent can look at the table the way people see it.
  const snap = await claude.call('snapshot');
  const png = Buffer.from(snap.content[0]!.data!, 'base64');
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.length).toBeGreaterThan(10_000);
  await writeFile('test-results/agent-snapshot.png', png);

  // Each player undoes only their own moves: the person has none, the agent can undo its last.
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await claude.call('undo');
  await expect
    .poll(async () => ((await table(page)).objects[hand!.id] as Stack).items.length)
    .toBe(3);

  await page.screenshot({ path: 'test-results/agent-round.png' });
  await claude.client.close();
});

test('an agent asks the person a question, who answers above their hand', async ({
  page,
  baseURL,
}) => {
  await openTable(page);
  const claude = await agent(baseURL!);
  const me = await page.evaluate(
    () => (window.__trayful!.store.getState() as unknown as { me: { player: { id: string } } }).me,
  );
  const start = JSON.parse(
    (await claude.call('wait_for_events', { seconds: 0 })).content[0]!.text!,
  ) as { next: number };

  await claude.call('prompt', {
    to: [me.player.id],
    kind: 'choice',
    title: 'Your turn',
    text: 'Take 2 coins or draw a card?',
    options: [
      { id: 'coins', label: 'Take 2 coins' },
      { id: 'card', label: 'Draw a card' },
    ],
  });
  const prompt = page.getByRole('dialog', { name: 'Your turn' });
  await expect(prompt).toContainText('Take 2 coins or draw a card?');
  await page.screenshot({ path: 'test-results/agent-prompt.png' });
  await prompt.getByRole('button', { name: 'Draw a card' }).click();
  await expect(prompt).toBeHidden();

  const page2 = JSON.parse(
    (await claude.call('wait_for_events', { since: start.next, seconds: 5 })).content[0]!.text!,
  ) as { events: { kind: string; answer?: unknown }[] };
  expect(page2.events.find((e) => e.kind === 'answered')).toMatchObject({ answer: ['card'] });
  await claude.client.close();
});

test('an agent move slides into place, ringed, and the agent waits for it', async ({
  page,
  baseURL,
}) => {
  await openTable(page);
  const claude = await agent(baseURL!);
  const started = Date.now();
  await claude.call('draw', { from: DECK, to: [400, 600], face: 'up' });
  // The agent hears back once the card has slid out of the deck for the person watching.
  expect(Date.now() - started).toBeGreaterThanOrEqual(400);
  const glides = await page.evaluate(
    () =>
      (window.__trayful!.store.getState() as unknown as { glides: Record<string, object> }).glides,
  );
  const drawn = Object.entries(glides).find(([id]) => id !== DECK);
  expect(drawn?.[1]).toMatchObject({ ring: true, from: { pos: expect.any(Array) } });
  expect(glides[DECK]).toMatchObject({ ring: true });
  await page.screenshot({ path: 'test-results/agent-ring.png' });
  await claude.client.close();
});

test('two agents join under names of their own, and people see who did what', async ({
  page,
  baseURL,
}) => {
  // A table of their own, so the agents do not sit in on other tests' turns.
  const claude = await agent(baseURL!);
  await claude.call('open_table', { project: 'harvest-moon', table: 'agent-seats', setup: false });
  const ada = await agent(baseURL!, 'Ada');
  const bo = await agent(baseURL!, 'Bo');
  await page.goto('/?project=harvest-moon&table=agent-seats');
  await page.waitForFunction(() => window.__trayful?.store.getState().status === 'online');

  await ada.call('draw', { from: DECK, to: 'hand:ada' });
  await expect(page.locator('.activity')).toContainText('Ada');
  await bo.call('draw', { from: DECK, to: 'hand:bo', count: 2 });
  await expect(page.locator('.activity')).toContainText('Bo');

  // Each is a player of their own, with a hand only they see.
  const players = page.getByRole('list', { name: 'Players' });
  await expect(players).toContainText('Ada');
  await expect(players).toContainText('Bo');
  expect((await bo.call('describe_table')).content[0]!.text).toContain('ada 1');
  await page.screenshot({ path: 'test-results/agent-seats.png' });

  // Each undoes only their own move: Bo's cards go back on the deck, Ada keeps hers.
  await bo.call('undo');
  const deck = async () =>
    ((await table(page, 'harvest-moon', 'agent-seats')).objects[DECK] as Stack).items.length;
  await expect.poll(deck).toBe(9);
  await claude.call('open_table', { project: 'harvest-moon', table: 'table-1' });
  await claude.client.close();
  await ada.client.close();
  await bo.client.close();
});
