import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/commands/index.js';
import { createTable } from '../../src/setup.js';
import { checkIntegrity, handOf, type Stack, type TableState } from '../../src/table/state.js';
import { AliasBook, lookedAt } from '../../src/views/privacy.js';
import { examplePath } from '../paths.js';

let project: ResolvedProject;
let setUp: TableState;
const DECK = 'deck:actions';

beforeAll(async () => {
  const result = await loadProject(examplePath('harvest-moon'));
  if (!result.project) throw new Error('example project failed to load');
  project = result.project;
  setUp = createTable(project, { name: 'test', seed: 42 });
});

const run = (state: TableState, command: Command) => applyCommand(state, command, project.types);
const itemsOf = (state: TableState) => (state.objects[DECK] as Stack).items;

describe('putting a pile in a new order', () => {
  it('puts the same pieces back in the order given, bottom to top', () => {
    const items = [...itemsOf(setUp)].reverse();
    const after = run(setUp, { type: 'order', id: DECK, items });
    expect(itemsOf(after)).toEqual(items);
    expect(checkIntegrity(after)).toEqual([]);
  });

  it.each<[string, (items: string[]) => unknown]>([
    ['a piece left out', (items) => items.slice(1)],
    ['a piece twice', (items) => [items[0], ...items.slice(0, -1)]],
    ['a piece from elsewhere', (items) => ['coins', ...items.slice(1)]],
    ['no list', () => 'all'],
  ])('refuses %s', (_, make) => {
    const items = make([...itemsOf(setUp)]) as string[];
    expect(() => run(setUp, { type: 'order', id: DECK, items })).toThrow('"items" must be');
  });

  it('gives the pile new stand-in ids, so nobody follows a card through it', () => {
    const book = new AliasBook(
      (() => {
        let n = 0;
        return () => String(n++);
      })(),
    );
    const top = itemsOf(setUp).at(-1)!;
    const before = book.alias(top);
    const command: Command = { type: 'order', id: DECK, items: [...itemsOf(setUp)] };
    const after = run(setUp, command);
    book.follow({ kind: 'apply', command }, after, setUp);
    expect(book.alias(top)).not.toBe(before);
  });
});

describe('the cards a player looks through', () => {
  it('are the ones asked for still in the pile, bottom to top, with their faces under stand-ins', () => {
    const items = itemsOf(setUp);
    const book = new AliasBook(() => 'x' + Math.random().toString(36).slice(2));
    const top2 = items.slice(-2);
    const cards = lookedAt(setUp, DECK, top2, book)!;
    expect(cards.map((c) => book.resolve(c.id))).toEqual(top2);
    expect(cards.every((c) => c.id.startsWith('hidden-'))).toBe(true);
    expect(cards[1]!.data).toEqual((setUp.objects[top2[1]!] as { data?: unknown }).data);
  });

  it('are none once the pile is gone or holds none of them', () => {
    const book = new AliasBook(() => 'y');
    expect(lookedAt(setUp, 'coins', ['coins'], book)).toBeUndefined();
    expect(lookedAt(setUp, DECK, ['coins'], book)).toBeUndefined();
  });
});

describe('putting a hand in a new order', () => {
  const dealt = () => run(setUp, { type: 'draw', from: DECK, count: 3, to: 'hand:alice' });
  const handIds = (state: TableState) => handOf(state, 'alice').map((p) => p.id);

  it('puts the cards in the order given, left to right, and touches nothing else', () => {
    const state = dealt();
    const items = [...handIds(state)].reverse();
    const after = run(state, { type: 'order', id: 'hand:alice', items });
    expect(handIds(after)).toEqual(items);
    expect(itemsOf(after)).toEqual(itemsOf(state));
    expect(checkIntegrity(after)).toEqual([]);
  });

  it('refuses a card that is not in the hand, or one left out', () => {
    const state = dealt();
    const [a, b] = handIds(state);
    expect(() => run(state, { type: 'order', id: 'hand:alice', items: [a!, b!] })).toThrow(
      'left to right',
    );
    const other = itemsOf(state)[0]!;
    expect(() => run(state, { type: 'order', id: 'hand:alice', items: [a!, b!, other] })).toThrow(
      'left to right',
    );
  });
});
