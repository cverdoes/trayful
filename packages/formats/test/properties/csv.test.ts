import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { csvTable, csvText, type CsvTable } from '../../src/loading/csv.js';

/** Data files written cell by cell read back as they were written. */

const cellArb = fc.oneof(
  fc.string({ maxLength: 8 }),
  fc.constantFrom('', ' ', ' a ', 'a,b', '"', 'say "hi"', 'two\nlines', 'cr\r\nlf', '\t', '#'),
);

const tableArb: fc.Arbitrary<CsvTable> = fc.integer({ min: 1, max: 5 }).chain((width) =>
  fc.record({
    header: fc.array(cellArb, { minLength: width, maxLength: width }),
    rows: fc.array(fc.array(cellArb, { minLength: width, maxLength: width }), { maxLength: 6 }),
  }),
);

describe('CSV data files', () => {
  it('read back every cell as it was written', async () => {
    await fc.assert(
      fc.property(tableArb, (table) => {
        expect(csvTable(csvText(table))).toEqual(table);
      }),
      { numRuns: 2000 },
    );
  });

  it('change nothing more when written again', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (text) => {
        let table: CsvTable;
        try {
          table = csvTable(text);
        } catch {
          return; // Not CSV: the loader reports it, and nothing is written back.
        }
        expect(csvTable(csvText(table))).toEqual(table);
      }),
      { numRuns: 2000 },
    );
  });
});
