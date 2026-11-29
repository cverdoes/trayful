import { describe, expect, it } from 'vitest';
import {
  chosenComponents,
  designsOf,
  isChosen,
  matchesSearch,
  onlyFor,
  type Spec,
} from '../../src/print/selection';

const specs: Spec[] = [
  { id: 'coin.1', type: 'coin', data: { value: 1 } },
  { id: 'coin.2', type: 'coin', data: { value: 1 } },
  { id: 'card.harvest.1', type: 'card', data: { title: 'Harvest', cost: 2 }, deck: 'market' },
  { id: 'card.harvest.2', type: 'card', data: { cost: 2, title: 'Harvest' }, deck: 'market' },
  { id: 'card.storm', type: 'card', data: { title: 'Storm', cost: 3 }, deck: 'market' },
  { id: 'board', type: 'board', data: {} },
];
const designs = designsOf(specs);

describe('designsOf', () => {
  it('groups copies with the same field values into one design, named by the ids they share', () => {
    expect(designs.map((d) => [d.id, d.copies.length])).toEqual([
      ['coin', 2],
      ['card.harvest', 2],
      ['card.storm', 1],
      ['board', 1],
    ]);
  });
});

describe('choosing what to print', () => {
  it('chooses everything when nothing is named', () => {
    expect(chosenComponents(designs, undefined, 'every')).toHaveLength(6);
  });

  it('names designs by their id, their component or their deck', () => {
    const named = (only: string[]) => designs.filter((d) => isChosen(d, only)).map((d) => d.id);
    expect(named(['card.storm'])).toEqual(['card.storm']);
    expect(named(['coin'])).toEqual(['coin']);
    expect(named(['market'])).toEqual(['card.harvest', 'card.storm']);
  });

  it('prints one copy of each design when asked', () => {
    expect(chosenComponents(designs, ['coin', 'card'], 'designs').map((s) => s.id)).toEqual([
      'coin.1',
      'card.harvest.1',
      'card.storm',
    ]);
  });

  it('writes the shortest list for what is ticked', () => {
    const all = new Set(designs.map((d) => d.id));
    expect(onlyFor(designs, all)).toBeUndefined();
    expect(onlyFor(designs, new Set(['card.harvest', 'card.storm', 'board']))).toEqual([
      'card',
      'board',
    ]);
    expect(onlyFor(designs, new Set(['card.storm']))).toEqual(['card.storm']);
    expect(onlyFor(designs, new Set())).toEqual([]);
  });
});

describe('matchesSearch', () => {
  const storm = designs[2]!;

  it('finds a design by its id, its component name or its text, ignoring case', () => {
    expect(matchesSearch(storm, { name: 'Event card' }, 'storm')).toBe(true);
    expect(matchesSearch(storm, { name: 'Event card' }, 'EVENT')).toBe(true);
    expect(matchesSearch(storm, undefined, '3')).toBe(true);
    expect(matchesSearch(storm, undefined, 'harvest')).toBe(false);
  });

  it('matches everything when the search is empty', () => {
    expect(matchesSearch(storm, undefined, '  ')).toBe(true);
  });
});
