import { describe, expect, it } from 'vitest';
import { csvTable, csvText } from '../../src/loading/csv.js';

describe('CSV tables', () => {
  it('reads a header and rows, padding short rows to the header', () => {
    expect(csvTable('﻿name, count\nForest,4\n\nLake\n')).toEqual({
      header: ['name', 'count'],
      rows: [
        ['Forest', '4'],
        ['Lake', ''],
      ],
    });
  });

  it('writes what it reads back, quoting only cells that need it', () => {
    const table = { header: ['name', 'text'], rows: [['Raid', 'Steal 1, "maybe" 2']] };
    const text = csvText(table);
    expect(text).toBe('name,text\nRaid,"Steal 1, ""maybe"" 2"\n');
    expect(csvTable(text)).toEqual(table);
  });

  it('keeps an empty cell in a file of one column, which a blank line would lose', () => {
    const table = { header: ['name'], rows: [['Raid'], [''], ['Trade']] };
    expect(csvText(table)).toBe('name\nRaid\n""\nTrade\n');
    expect(csvTable(csvText(table))).toEqual(table);
  });
});
