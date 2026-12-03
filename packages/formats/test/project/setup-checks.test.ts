import { describe, expect, it } from 'vitest';
import type { ResolvedType } from '../../src/project/resolved.js';
import type { SetupFile, SetupStep } from '../../src/schemas/index.js';
import { setupProblems, snapSpotCount, type Known } from '../../src/project/setup-checks.js';

const board = {
  id: 'board',
  is: 'piece',
  container: [
    { id: 'row', grid: { origin: [0, 0], cols: 3, rows: 1, cell: 10 } },
    { id: 'pool', area: { at: [0, 0], size: 10 } },
  ],
} as unknown as ResolvedType;

const known: Known = {
  types: { board, card: { id: 'card', is: 'piece' } as unknown as ResolvedType },
  components: [
    { id: 'board', type: 'board', data: {} },
    { id: 'card.a', type: 'card', data: {} },
    { id: 'card.b', type: 'card', data: {} },
    { id: 'meeple.red.1', type: 'meeple', data: {} },
  ],
  decks: { main: ['card.a', 'card.b'] },
  brokenTypes: new Set(['typo']),
  brokenDecks: new Set(['broken']),
  kitColors: [],
};

/** Problems with a setup of these steps, at paths inside its first step. */
function stepProblems(step: SetupStep, k: Known) {
  return setupProblems({ kind: 'setup', steps: [step] }, k).map((p) => ({
    ...p,
    path: p.path.slice(2),
  }));
}

const messages = (step: SetupStep) => stepProblems(step, known).map((p) => p.message);

describe('the steps of a setup', () => {
  it('accepts steps that refer to things that exist', () => {
    expect(messages({ place: 'board', at: [0, 0] })).toEqual([]);
    expect(messages({ place: { deck: 'main' }, at: 'board/row/2', shuffle: true })).toEqual([]);
    expect(messages({ deal: { from: 'main', to: 'board/pool', count: 1 } })).toEqual([]);
    expect(messages({ shuffle: 'main' })).toEqual([]);
  });

  it("accepts the start of components' ids up to a dot, and nothing shorter", () => {
    expect(messages({ place: 'meeple.red', at: [0, 0] })).toEqual([]);
    expect(messages({ place: 'meeple.r', at: [0, 0] })).toHaveLength(1);
  });

  it('reports unknown pieces and decks, and shuffling a single piece', () => {
    expect(stepProblems({ place: 'nope', at: [0, 0], shuffle: true }, known)).toEqual([
      { path: ['place'], message: '"nope" is not a component in the library or the inventory.' },
      { path: ['shuffle'], message: 'Only a deck can be shuffled.' },
    ]);
    expect(stepProblems({ deal: { from: 'side', to: [0, 0], count: 1 } }, known)).toEqual([
      { path: ['deal', 'from'], message: 'Unknown deck "side".' },
    ]);
  });

  it('stays quiet about components and decks already reported as broken', () => {
    expect(messages({ place: 'typo', at: 'typo/row' })).toEqual([]);
    expect(messages({ shuffle: 'broken' })).toEqual([]);
  });

  it('checks drop area references', () => {
    const target = (at: string) => messages({ place: 'board', at });
    expect(target('board')).toEqual([
      '"board" should look like "board/target" or "board/target/index".',
    ]);
    expect(target('table/row')).toEqual(['"table" is not in the inventory.']);
    expect(target('card/row')).toEqual([
      'There are 2 "card" components; use the id of one, such as "card.a".',
    ]);
    expect(target('board/column')).toEqual(['"board" has no drop area "column".']);
    expect(target('board/pool/0')).toEqual([
      'Drop area "pool" is a free area and has no numbered spots.',
    ]);
    expect(target('board/row/3')).toEqual(['Spot 3 is out of range; "row" has spots 0 to 2.']);
  });
});

describe('a setup for a range of player counts', () => {
  const setup = (extra: Partial<SetupFile>): SetupFile => ({
    kind: 'setup',
    players: { min: 2, max: 3 },
    seats: [{ id: 'red' }, { id: 'blue' }, { id: 'green' }],
    steps: [],
    ...extra,
  });
  const problems = (extra: Partial<SetupFile>) => setupProblems(setup(extra), known);

  it('is checked for each count, and says which counts a problem has when not all', () => {
    expect(problems({ steps: [{ for: 'seat', place: 'meeple.{seat}', at: [0, 0] }] })).toEqual([
      {
        path: ['steps', 0, 'place'],
        message: '"meeple.blue" is not a component in the library or the inventory.',
      },
      {
        path: ['steps', 0, 'place'],
        message:
          'With 3 players: "meeple.green" is not a component in the library or the inventory.',
      },
    ]);
    expect(problems({ steps: [{ place: 'card.a', at: { 2: [0, 0] } }] })).toEqual([
      { path: ['steps', 0, 'at'], message: 'With 3 players: There is no value for 3 players.' },
    ]);
  });

  it('needs a count for what depends on one, and a step with "for" for "{seat}"', () => {
    const plain = (step: SetupStep) =>
      setupProblems({ kind: 'setup', steps: [step] }, known).map((p) => p.message);
    expect(plain({ place: 'board', at: [0, 0], players: [2] })).toEqual([
      'Only a setup with "players" or "seats" can run a step for some counts.',
    ]);
    expect(plain({ deal: { from: 'main', to: [0, 0], count: { 2: 1 } } })).toEqual([
      'A value for each player count needs "players" or "seats" in the setup.',
    ]);
    expect(plain({ for: 'seat', shuffle: 'main' })).toEqual([
      '"for: seat" needs the setup\'s "seats".',
    ]);
    expect(plain({ place: 'meeple.{seat}', at: [0, 0] })).toEqual([
      '"{seat}" and "{n}" only work in a step with "for".',
    ]);
  });

  it('needs a seat for every player, and seats unlike the surfaces', () => {
    expect(problems({ players: { min: 2, max: 4 } })).toEqual([
      { path: ['players'], message: '4 players need 4 seats; there are 3.' },
    ]);
    expect(problems({ players: { min: 3, max: 2 } })).toEqual([
      { path: ['players'], message: '"min" (3) is more than "max" (2).' },
    ]);
    expect(problems({ surfaces: [{ id: 'red' }] })).toEqual([
      { path: ['seats', 0, 'id'], message: '"red" is already a seat or surface.' },
    ]);
  });
});

describe('snapSpotCount', () => {
  it('counts grid cells and points, and has no count for an area', () => {
    expect(snapSpotCount({ id: 'g', grid: { origin: [0, 0], cols: 3, rows: 2, cell: 1 } })).toBe(6);
    expect(
      snapSpotCount({
        id: 'p',
        points: [
          [0, 0],
          [1, 1],
        ],
      }),
    ).toBe(2);
    expect(snapSpotCount({ id: 'a', area: { at: [0, 0], size: 1 } })).toBeUndefined();
  });
});
