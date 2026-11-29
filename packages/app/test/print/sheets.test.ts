import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import { defaultOptions, type PrintOptions } from '../../src/print/options';
import type { Spec } from '../../src/print/selection';
import { printSheets, sheetsSummary } from '../../src/print/sheets';

const types: Record<string, ComponentType> = {
  card: { id: 'card', size: [63, 88], is: 'piece', flippable: true },
  wide: { id: 'wide', size: [120, 60], is: 'piece' },
  map: { id: 'map', size: [500, 500], is: 'zone' },
};
const options = (change: Partial<PrintOptions> = {}): PrintOptions => ({
  ...defaultOptions(['sv-SE']),
  ...change,
});
const many = (type: string, n: number): Spec[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${type}.${i}`, type, data: {} }));

describe('printSheets', () => {
  it('follows each sheet of fronts with its backs, an empty one where nothing has a back', () => {
    const portrait = options({ orientation: 'portrait' });
    const sheets = printSheets([...many('card', 10), ...many('wide', 8)], types, portrait);
    // A4 portrait holds 9 cards, then a card and three of the wide pieces, then four, then one.
    expect(sheets.pages.map((p) => [p.face, p.items.length])).toEqual([
      ['up', 9],
      ['down', 9],
      ['up', 4],
      ['down', 1],
      ['up', 4],
      ['down', 0],
      ['up', 1],
      ['down', 0],
    ]);
  });

  it('prints only fronts, or only the backs that are there, when asked', () => {
    const specs = [...many('card', 10), ...many('wide', 8)];
    const fronts = options({ orientation: 'portrait', sides: 'fronts' });
    expect(printSheets(specs, types, fronts).pages.map((p) => p.face)).toEqual([
      'up',
      'up',
      'up',
      'up',
    ]);
    const backs = options({ orientation: 'portrait', sides: 'backs' });
    expect(printSheets(specs, types, backs).pages.map((p) => p.items.length)).toEqual([9, 1]);
  });

  it('prints no backs at all for a box without two-sided components', () => {
    expect(printSheets(many('wide', 2), types, options()).pages.map((p) => p.face)).toEqual(['up']);
  });

  it('turns the paper whichever way takes fewer sheets', () => {
    // Portrait A4 holds four 120 × 60 mm pieces, landscape six; for cards it is nine to eight.
    const wide = printSheets(many('wide', 12), types, options());
    expect(wide.landscape).toBe(true);
    expect(wide.size).toEqual([297, 210]);
    expect(printSheets(many('card', 9), types, options()).landscape).toBe(false);
    expect(printSheets(many('card', 1), types, options()).landscape).toBe(false);
    expect(
      printSheets(many('card', 9), types, options({ orientation: 'landscape' })).landscape,
    ).toBe(true);
  });

  it('keeps a type together whatever order the box lists it in, and leaves out unknown types', () => {
    const specs = [...many('card', 1), ...many('wide', 1), ...many('card', 1), ...many('ghost', 1)];
    const [front] = printSheets(specs, types, options()).pages;
    expect(front!.items.map((p) => p.item.spec.id)).toEqual(['card.0', 'card.0', 'wide.0']);
  });
});

describe('sheetsSummary', () => {
  it('says how many sheets, how to print them, and what was shrunk', () => {
    const sheets = printSheets([...many('card', 3), ...many('map', 1)], types, options());
    expect(sheetsSummary(sheets, options())).toBe(
      '2 sheets, printed on both sides with the printer turning the paper on its long edge. Print at 100% scale on A4, portrait; choose “Save as PDF” to get a file. 1 component larger than the paper is shrunk to fit.',
    );
  });

  it('names a custom paper and pages of backs', () => {
    const custom = options({ paper: 'custom', custom: [200, 280], sides: 'backs' });
    expect(sheetsSummary(printSheets(many('card', 2), types, custom), custom)).toBe(
      '1 page of backs. Print at 100% scale on 200 × 280 mm paper, portrait; choose “Save as PDF” to get a file.',
    );
  });

  it('says when nothing is chosen', () => {
    expect(sheetsSummary(printSheets([], types, options()), options())).toBe(
      'Nothing is chosen to print.',
    );
  });
});
