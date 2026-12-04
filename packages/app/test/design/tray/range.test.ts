import { describe, expect, it } from 'vitest';
import { copiedCells } from '../../../src/design/tray/grid';
import { boundsOf, copiedText, inBounds, pastedRows } from '../../../src/design/tray/range';
import type { Column, Values } from '../../../src/design/tray/tray';

const columns: Column[] = [
  { name: 'name', field: { type: 'string', optional: true } },
  { name: 'cost', field: { type: 'int', optional: true } },
  { name: 'suit', field: { type: 'enum', enum: ['red', 'green'], optional: true } },
];

const rows: Values[] = [
  { name: 'Harvest', cost: 1, suit: 'green' },
  { name: 'Raid', cost: 2, suit: 'red', count: 2 },
];

describe('a block of picked cells', () => {
  it('covers the cells between where it started and where it is now, either way round', () => {
    const bounds = boundsOf({ anchor: { row: 2, col: 3 }, focus: { row: 0, col: 1 } });
    expect(bounds).toEqual({ top: 0, left: 1, bottom: 2, right: 3 });
    expect(inBounds(bounds, { row: 1, col: 2 })).toBe(true);
    expect(inBounds(bounds, { row: 1, col: 0 })).toBe(false);
  });

  it('copies out as a spreadsheet does, quoting cells that hold tabs, lines or quotes', () => {
    const cells = [
      ['Harvest', 'Gain "2" grain.'],
      ['Raid', 'Steal\\tone.\\nThen run.'],
    ].map((line) => line.map((text) => text.replaceAll('\\t', '\t').replaceAll('\\n', '\n')));
    const text = copiedText(
      { top: 0, left: 0, bottom: 1, right: 1 },
      ({ row, col }) => cells[row]![col]!,
    );
    expect(text).toBe('Harvest\t"Gain ""2"" grain."\nRaid\t"Steal\tone.\nThen run."');
    expect(copiedCells(text)).toEqual(cells);
  });
});

describe('pasting into designs typed in rows', () => {
  it('writes values of each field’s kind from the cell pasted in, adding rows', () => {
    const pasted = pastedRows(rows, columns, { row: 1, col: 1 }, '3\tgreen\t4\n5\tred\n');
    expect(pasted).toEqual([
      rows[0],
      { name: 'Raid', cost: 3, suit: 'green', count: 4 },
      { cost: 5, suit: 'red' },
    ]);
  });

  it('takes a value out for an empty cell, keeps text that does not fit, and leaves out cells past the copies', () => {
    const pasted = pastedRows(rows, columns, { row: 0, col: 1 }, '\tblue\t2\textra');
    expect(pasted?.[0]).toEqual({ name: 'Harvest', suit: 'blue', count: 2 });
  });

  it('leaves a single cell to the box it is pasted in', () => {
    expect(pastedRows(rows, columns, { row: 0, col: 0 }, 'Feast')).toBeUndefined();
  });
});
