import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import {
  backFile,
  cellSize,
  decksOf,
  deckSheets,
  gridFor,
  loadingNotes,
  MAX_CARDS,
} from '../../src/print/deckSheets';
import { designsOf, type Spec } from '../../src/print/selection';

const card = (id: string, size: [number, number] = [63, 88]): ComponentType => ({
  id,
  size,
  is: 'piece',
  flippable: true,
  stackable: true,
});
const types: Record<string, ComponentType> = {
  action: card('action'),
  event: card('event'),
  mini: card('mini', [44, 68]),
  tile: { id: 'tile', size: 30, is: 'piece', stackable: true },
  board: { id: 'board', size: [200, 200], is: 'zone', flippable: true },
};
const specs: Spec[] = [
  { id: 'action.harvest.1', type: 'action', data: { t: 'Harvest' }, deck: 'actions' },
  { id: 'action.harvest.2', type: 'action', data: { t: 'Harvest' }, deck: 'actions' },
  { id: 'action.raid', type: 'action', data: { t: 'Raid' }, deck: 'actions' },
  { id: 'event.storm', type: 'event', data: {} },
  { id: 'mini.a', type: 'mini', data: { t: 'A' }, deck: 'market' },
  { id: 'action.trade', type: 'action', data: { t: 'Trade' }, deck: 'market' },
  { id: 'tile', type: 'tile', data: {} },
  { id: 'board', type: 'board', data: {} },
];
const designs = designsOf(specs);

describe('decksOf', () => {
  it('makes decks of stackable two-sided components, every copy, by deck or else by component', () => {
    const decks = decksOf(designs, types, undefined);
    expect(decks.map((deck) => [deck.name, deck.cards.map((d) => d.id)])).toEqual([
      ['actions', ['action.harvest', 'action.harvest', 'action.raid']],
      ['event', ['event.storm']],
      ['market-mini', ['mini.a']],
      ['market-action', ['action.trade']],
    ]);
  });

  it('keeps to the chosen designs', () => {
    expect(decksOf(designs, types, ['action.raid']).map((deck) => deck.name)).toEqual(['actions']);
    expect(decksOf(designs, types, ['tile', 'board'])).toEqual([]);
  });

  it('makes deck names safe for file names', () => {
    const named = designsOf([{ id: 'event.x', type: 'event', data: {}, deck: ' Big deck / 2 ' }]);
    expect(decksOf(named, types, undefined)[0]!.name).toBe('Big-deck-2');
  });
});

describe('gridFor', () => {
  it('fits the cards and the hidden card, 10 across at most and never under 2 × 2', () => {
    expect(gridFor(1)).toEqual({ columns: 2, rows: 2 });
    expect(gridFor(5)).toEqual({ columns: 6, rows: 2 });
    expect(gridFor(15)).toEqual({ columns: 10, rows: 2 });
    expect(gridFor(MAX_CARDS)).toEqual({ columns: 10, rows: 7 });
  });
});

describe('cellSize', () => {
  it('keeps a full sheet within 4096 pixels a side', () => {
    expect(cellSize({ columns: 10, rows: 7 }, [63, 88])).toEqual([409, 572]);
  });

  it('draws a small deck at 300 dpi, no sharper', () => {
    expect(cellSize({ columns: 2, rows: 2 }, [63, 88])).toEqual([744, 1039]);
  });
});

describe('deckSheets', () => {
  it('splits a deck of more than 69 cards over numbered sheets', () => {
    const many = designsOf(
      Array.from({ length: 75 }, (_, i) => ({ id: `event.e${i}`, type: 'event', data: { i } })),
    );
    const sheets = deckSheets(decksOf(many, types, undefined));
    expect(sheets.map((s) => [s.name, s.cards.length, s.grid])).toEqual([
      ['event-1', 69, { columns: 10, rows: 7 }],
      ['event-2', 6, { columns: 7, rows: 2 }],
    ]);
    expect(backFile(sheets[1]!, true)).toBe('event-back.png');
    expect(backFile(sheets[1]!, false)).toBe('event-2-backs.png');
  });
});

describe('loadingNotes', () => {
  it('says what to type into the Custom Deck dialog for each sheet', () => {
    const sheets = deckSheets(decksOf(designs, types, ['actions']));
    const notes = loadingNotes('harvest', sheets, () => true);
    expect(notes).toContain('Tabletop Simulator deck sheets for harvest');
    expect(notes).toContain(
      [
        'actions.png',
        '  Face: actions.png',
        '  Unique Backs: off',
        '  Back: actions-back.png',
        '  Width: 4',
        '  Height: 2',
        '  Number: 3',
        '  Sideways: off',
      ].join('\n'),
    );
  });
});
