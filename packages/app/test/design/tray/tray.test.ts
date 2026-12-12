import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import {
  broughtIn,
  columnsOf,
  designRows,
  withDesignRows,
  copiesColumn,
  designCount,
  designData,
  entrySettings,
  entrySummary,
  inKit,
  withKit,
  everyTile,
  newEntry,
  pieceCount,
  replaced,
  shapeOf,
  tiledImage,
  nextColumn,
  withColumn,
  withKey,
  withoutColumn,
  withUsedTables,
  withValue,
  type TrayEntry,
} from '../../../src/design/tray/tray';

const terrain: ComponentType = {
  id: 'terrain',
  name: 'Terrain tile',
  size: 50,
  is: 'piece',
  fields: { name: 'string?' },
  face: { shape: 'hex', image: { asset: 'terrain', tile: 'instance' } },
};
const images = { terrain: { file: 'assets/terrain.png', rows: 4, cols: 6 } };

describe('the Tray', () => {
  it('fills in the tile first, then the fields', () => {
    expect(columnsOf(terrain).map((c) => c.name)).toEqual(['tile', 'name']);
  });

  it('makes one design per tile of the sheet a component picks from, as a deck', () => {
    const image = tiledImage(terrain, images)!;
    const entry = everyTile(terrain, image);
    expect(entry.deck).toBe('terrain-tile');
    expect(shapeOf(entry)).toBe('each');
    expect(designCount(entry, {})).toBe(24);
    expect(tiledImage({ ...terrain, face: { image: 'terrain' } }, images)).toBeUndefined();
  });

  it('counts the designs of each shape of entry', () => {
    const tables = { 'data/t.csv': { header: ['name'], rows: [['a'], ['b'], ['c']] } };
    expect(designCount(newEntry('rows'), tables)).toBe(1);
    expect(designCount({ data: { name: 'Forest' } }, tables)).toBe(1);
    expect(designCount({ items: [{}, {}] }, tables)).toBe(2);
    expect(designCount({ each: { a: [1, 2], b: ['x', 'y', 'z'] } }, tables)).toBe(6);
    expect(designCount({ from: 'data/t.csv' }, tables)).toBe(3);
    expect(shapeOf({ from: 'data/t.csv' })).toBe('csv');
  });

  it('counts the pieces an entry puts in the box', () => {
    const tables = {
      'data/t.csv': {
        header: ['name', 'count'],
        rows: [
          ['a', '2'],
          ['b', ''],
          ['c', 'x'],
        ],
      },
      'data/plain.csv': { header: ['name'], rows: [['a'], ['b']] },
    };
    expect(pieceCount({ data: { name: 'Forest' } }, tables)).toBe(1);
    expect(pieceCount({ count: 3, items: [{ count: 2 }, {}] }, tables)).toBe(5);
    expect(pieceCount({ count: 2, each: { a: [1, 2], b: ['x', 'y', 'z'] } }, tables)).toBe(12);
    // A row's own count wins; an empty or unreadable one leaves it to the entry.
    expect(pieceCount({ count: 3, from: 'data/t.csv' }, tables)).toBe(8);
    expect(pieceCount({ from: 'data/plain.csv' }, tables)).toBe(2);
    expect(pieceCount({ from: 'data/missing.csv' }, tables)).toBe(0);
  });

  it('takes out values and keys that are cleared, so the file stays short', () => {
    expect(withValue({ name: 'Forest' }, 'name', undefined)).toBeUndefined();
    expect(withValue(undefined, 'tile', 3)).toEqual({ tile: 3 });
    expect(withKey({ deck: 'terrain', count: 2 }, 'deck', undefined)).toEqual({ count: 2 });
    expect(replaced(['a', 'b', 'c'], 1, undefined)).toEqual(['a', 'c']);
    expect(replaced(['a', 'b'], 0, 'z')).toEqual(['z', 'b']);
  });
});

describe('the settings an entry shows', () => {
  const columns = columnsOf(terrain);
  const tables = {
    'data/copies.csv': { header: ['name', 'copies'], rows: [['Forest', '2']] },
    'data/plain.csv': { header: ['name'], rows: [['Forest']] },
  };
  const shown = (entry: TrayEntry, sets = 1, fields = columns) =>
    entrySettings(entry, sets, fields, tables);

  it('names a deck only when the component has several sets', () => {
    expect(shown({ deck: 'tiles' }).deck).toBe(false);
    expect(shown({}, 2).deck).toBe(true);
  });

  it('gives a plain count for a component with no fields', () => {
    expect(shown({}, 1, []).copies).toBe('plain');
  });

  it("leaves rows' copies to the grid, unless the entry already gives a default", () => {
    expect(shown({ items: [{ name: 'Forest' }] }).copies).toBeUndefined();
    expect(shown({ count: 2, items: [{ name: 'Forest' }] }).copies).toBe('default');
    expect(shown({ from: 'data/copies.csv' }).copies).toBeUndefined();
  });

  it('asks for copies of each where there is no copies column', () => {
    expect(shown({ each: { tile: [0, 1] } }).copies).toBe('each');
    expect(shown({ from: 'data/plain.csv' }).copies).toBe('each');
  });

  it("finds a CSV file's copies column by either name", () => {
    expect(copiesColumn({ header: ['name', 'copies'], rows: [] })).toBe(1);
    expect(copiesColumn({ header: ['count', 'name'], rows: [] })).toBe(0);
    expect(copiesColumn({ header: ['name'], rows: [] })).toBe(-1);
  });
});

describe('designs typed into an entry', () => {
  it('are rows, whether the inventory has one design or several', () => {
    expect(designRows({})).toEqual([{}]);
    expect(designRows({ data: { name: 'Forest' } })).toEqual([{ name: 'Forest' }]);
    expect(designRows({ items: [{ tile: 1 }, { tile: 2 }] })).toEqual([{ tile: 1 }, { tile: 2 }]);
  });

  it('stay one design in the inventory until there is more to say', () => {
    expect(withDesignRows({ deck: 'land' }, [{ name: 'Forest' }])).toEqual({
      deck: 'land',
      data: { name: 'Forest' },
    });
    expect(withDesignRows({ data: { name: 'Forest' } }, [{}])).toEqual({});
  });

  it('become items with a second row, or with copies of their own', () => {
    const forest = { count: 2, data: { name: 'Forest' } };
    expect(withDesignRows(forest, [{ name: 'Forest' }, {}])).toEqual({
      count: 2,
      items: [{ name: 'Forest' }, {}],
    });
    expect(withDesignRows(forest, [{ name: 'Forest', count: 3 }])).toEqual({
      count: 2,
      items: [{ name: 'Forest', count: 3 }],
    });
  });

  it('stay items once they are, and keep the values the entry shares', () => {
    const entry = { data: { suit: 'red' }, items: [{ name: 'Raid' }, { name: 'Storm' }] };
    expect(withDesignRows(entry, [{ name: 'Raid' }])).toEqual({
      data: { suit: 'red' },
      items: [{ name: 'Raid' }],
    });
  });

  it("come in from a CSV file as values of their fields' kinds", () => {
    const columns = columnsOf({
      ...terrain,
      fields: { name: 'string', cost: 'int', wild: 'bool?', suit: { enum: ['red', 2] } },
    });
    const table = {
      header: ['name', 'cost', 'wild', 'suit', 'copies', 'note', ''],
      rows: [
        ['Forest', '2', 'yes', '2', '3', 'x', 'y'],
        ['7', 'many', '', 'red', '', '', ''],
      ],
    };
    expect(
      broughtIn(
        { deck: 'land', count: 2, from: 'data/land.csv', sheet: 'https://docs.google.com/x' },
        table,
        columns,
      ),
    ).toEqual({
      deck: 'land',
      count: 2,
      items: [
        { name: 'Forest', cost: 2, wild: true, suit: 2, count: 3, note: 'x' },
        // Text that is no number stays, for the project's checks to report.
        { name: '7', cost: 'many', suit: 'red' },
      ],
    });
  });
});

describe('CSV tables', () => {
  const table = {
    header: ['title', 'cost'],
    rows: [
      ['Storm', '2'],
      ['Feast', '1'],
    ],
  };

  it('adds and takes out columns in every row', () => {
    expect(withColumn(table, 'suit')).toEqual({
      header: ['title', 'cost', 'suit'],
      rows: [
        ['Storm', '2', ''],
        ['Feast', '1', ''],
      ],
    });
    expect(withoutColumn(table, 0)).toEqual({ header: ['cost'], rows: [['2'], ['1']] });
  });

  it('names a new column after the first field without one, then copies', () => {
    const field = { type: 'string', optional: true } as const;
    const columns = ['title', 'suit'].map((name) => ({ name, field }));
    expect(nextColumn(table, columns)).toBe('suit');
    expect(nextColumn(withColumn(table, 'suit'), columns)).toBe('copies');
    expect(nextColumn(withColumn(withColumn(table, 'suit'), 'copies'), columns)).toBe('');
  });

  it('sends only the CSV files the entries still read', () => {
    const tray = { entries: [{ from: 'a.csv' }], tables: { 'a.csv': table, 'b.csv': table } };
    expect(Object.keys(withUsedTables(tray).tables)).toEqual(['a.csv']);
  });
});

describe('the design being edited', () => {
  const card: ComponentType = {
    id: 'card',
    size: [63, 88],
    is: 'piece',
    fields: { title: 'string', cost: 'int?' },
    face: { shape: 'rect' },
  };
  const columns = columnsOf(card);

  it('is a typed row as it stands', () => {
    const entry: TrayEntry = { items: [{ title: 'Harvest' }, { title: 'Raid', cost: 2 }] };
    expect(designData(entry, {}, columns, 1)).toEqual({ title: 'Raid', cost: 2 });
    expect(designData({ data: { title: 'Only' } }, {}, columns, 0)).toEqual({ title: 'Only' });
    expect(designData(entry, {}, columns, 5)).toBeUndefined();
  });

  it('reads a row of a CSV file the way its fields say, leaving empty cells out', () => {
    const tables = {
      'data/cards.csv': {
        header: ['title', 'cost', 'note'],
        rows: [
          ['Plough', '1', ''],
          ['Storm', 'many', 'wild'],
        ],
      },
    };
    const entry = { from: 'data/cards.csv' };
    expect(designData(entry, tables, columns, 0)).toEqual({ title: 'Plough', cost: 1 });
    expect(designData(entry, tables, columns, 1)).toEqual({
      title: 'Storm',
      cost: 'many',
      note: 'wild',
    });
    expect(designData(entry, tables, columns, 2)).toBeUndefined();
    expect(designData({ from: 'data/gone.csv' }, tables, columns, 0)).toBeUndefined();
  });
});

describe('the player kit', () => {
  const pawn: ComponentType = { id: 'pawn', size: 16, is: 'piece', face: { fill: '{{player}}' } };

  it('gives a pawn no column for its player, which the kit fills in', () => {
    expect(columnsOf(pawn)).toEqual([]);
    const own = { ...pawn, fields: { player: 'string' } } satisfies ComponentType;
    expect(columnsOf(own).map((c) => c.name)).toEqual(['player']);
  });

  it('puts every entry that can be in the kit, and takes them all out again', () => {
    const entries: TrayEntry[] = [{ count: 2 }, { each: { size: [1, 2] } }];
    const kit = withKit(entries, true);
    expect(kit).toEqual([{ count: 2, kit: true }, { each: { size: [1, 2] } }]);
    expect(inKit(kit)).toBe(true);
    expect(withKit(kit, false)).toEqual(entries);
    expect(inKit(entries)).toBe(false);
  });

  it('adds one design to the kit when no entry can be in it', () => {
    expect(withKit([], true)).toEqual([{ kit: true }]);
    expect(withKit([{ each: { size: [1] } }], true)).toEqual([
      { each: { size: [1] } },
      { kit: true },
    ]);
  });

  it('counts a kit entry per player and for every player', () => {
    expect(entrySummary({ kit: true, count: 5 }, {}, 4)).toBe(
      '1 variant · 5 per player · 20 in the box',
    );
    expect(entrySummary({ count: 5 }, {}, 4)).toBe('1 variant · 5 in the box');
  });
});
