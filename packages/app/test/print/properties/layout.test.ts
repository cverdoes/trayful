import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  backsFor,
  layOut,
  type Placed,
  type Printable,
  type Sheet,
} from '../../../src/print/layout';
import { cropMarks } from '../../../src/print/marks';
import { CUSTOM_PAPER, MAX_BLEED, MAX_MARGIN } from '../../../src/print/options';
import { PAPERS, type PaperSize } from '../../../src/print/paper';

/**
 * Whatever is printed, on whatever paper: everything is printed once, in order, at its
 * real size when it fits, inside the margins, with nothing over anything else, and the
 * crop marks and backs land where they should.
 */

/** Room for rounding: layouts add up millimetres in floating point. */
const EPSILON = 1e-6;
/** How far a crop mark stays from the pictures (`MARK_GAP` in marks.ts). */
const MARK_GAP = 1;

const paperArb: fc.Arbitrary<PaperSize> = fc.oneof(
  fc.constantFrom(...Object.values(PAPERS).map((paper) => paper.size)),
  fc.tuple(
    fc.integer({ min: CUSTOM_PAPER[0], max: 600 }),
    fc.integer({ min: CUSTOM_PAPER[0], max: 600 }),
  ),
);

const sheetArb: fc.Arbitrary<Sheet> = fc.record({
  size: paperArb,
  margin: fc.integer({ min: 0, max: MAX_MARGIN }),
  bleed: fc.integer({ min: 0, max: MAX_BLEED }),
  marks: fc.boolean(),
});

/** Real component sizes, and a few too large for most paper; runs of one size make grids. */
const sizeArb = fc.constantFrom<[number, number]>(
  [63, 88],
  [63, 63],
  [44, 68],
  [25, 25],
  [30.5, 30.5],
  [120, 80],
  [300, 300],
  [500, 200],
);

const printablesArb: fc.Arbitrary<Printable<number>[]> = fc
  .array(fc.tuple(sizeArb, fc.integer({ min: 1, max: 12 })), { maxLength: 6 })
  .map((runs) =>
    runs
      .flatMap(([size, copies]) => Array.from({ length: copies }, () => size))
      .map((size, item) => ({ item, size })),
  );

/** A sheet whose printable area is larger than its bleed, so anything can be printed on it. */
const usable = (sheet: Sheet): boolean =>
  Math.min(...sheet.size) - 2 * sheet.margin > 2 * sheet.bleed;

/** What an item takes on paper: its trim box with the bleed around it. */
const cellOf = (p: Placed<number>, bleed: number) => ({
  left: p.x - bleed,
  top: p.y - bleed,
  right: p.x + p.w + bleed,
  bottom: p.y + p.h + bleed,
});

describe('laying components out on sheets', () => {
  it('prints everything once, in order, at its real size when it fits', async () => {
    await fc.assert(
      fc.property(printablesArb, sheetArb, (printables, sheet) => {
        fc.pre(usable(sheet));
        const pages = layOut(printables, sheet);
        expect(pages.every((page) => page.length > 0)).toBe(true);
        const placed = pages.flat();
        expect(placed.map((p) => p.item)).toEqual(printables.map((p) => p.item));
        for (const p of placed) {
          const [w, h] = printables[p.item]!.size;
          expect(p.w).toBeCloseTo(w * p.scale);
          expect(p.h).toBeCloseTo(h * p.scale);
          const fits =
            w + 2 * sheet.bleed <= sheet.size[0] - 2 * sheet.margin &&
            h + 2 * sheet.bleed <= sheet.size[1] - 2 * sheet.margin;
          if (fits) expect(p.scale).toBe(1);
          else expect(p.scale).toBeLessThan(1);
        }
      }),
      { numRuns: 1000 },
    );
  });

  it('keeps every picture, bleed and all, inside the margins and off the others', async () => {
    await fc.assert(
      fc.property(printablesArb, sheetArb, (printables, sheet) => {
        fc.pre(usable(sheet));
        for (const page of layOut(printables, sheet)) {
          const cells = page.map((p) => cellOf(p, sheet.bleed));
          for (const cell of cells) {
            expect(cell.left).toBeGreaterThanOrEqual(sheet.margin - EPSILON);
            expect(cell.top).toBeGreaterThanOrEqual(sheet.margin - EPSILON);
            expect(cell.right).toBeLessThanOrEqual(sheet.size[0] - sheet.margin + EPSILON);
            expect(cell.bottom).toBeLessThanOrEqual(sheet.size[1] - sheet.margin + EPSILON);
          }
          cells.forEach((a, i) => {
            for (const b of cells.slice(i + 1)) {
              const apart =
                a.right <= b.left + EPSILON ||
                b.right <= a.left + EPSILON ||
                a.bottom <= b.top + EPSILON ||
                b.bottom <= a.top + EPSILON;
              expect(apart).toBe(true);
            }
          });
        }
      }),
      { numRuns: 1000 },
    );
  });

  it('draws crop marks on the paper, clear of every picture', async () => {
    await fc.assert(
      fc.property(printablesArb, sheetArb, (printables, sheet) => {
        fc.pre(usable(sheet));
        for (const page of layOut(printables, { ...sheet, marks: true })) {
          const cells = page.map((p) => cellOf(p, sheet.bleed));
          for (const line of cropMarks(page, sheet.size, sheet.bleed)) {
            const [x1, x2] = [Math.min(line.x1, line.x2), Math.max(line.x1, line.x2)];
            const [y1, y2] = [Math.min(line.y1, line.y2), Math.max(line.y1, line.y2)];
            expect(x1).toBeGreaterThanOrEqual(0);
            expect(y1).toBeGreaterThanOrEqual(0);
            expect(x2).toBeLessThanOrEqual(sheet.size[0]);
            expect(y2).toBeLessThanOrEqual(sheet.size[1]);
            for (const cell of cells) {
              // A mark keeps a millimetre clear of every picture, so a cut along it never shows it.
              const crosses =
                x1 < cell.right + MARK_GAP - EPSILON &&
                x2 > cell.left - MARK_GAP + EPSILON &&
                y1 < cell.bottom + MARK_GAP - EPSILON &&
                y2 > cell.top - MARK_GAP + EPSILON;
              expect(crosses).toBe(false);
            }
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it('puts each back behind its front, for either way of turning the paper', async () => {
    await fc.assert(
      fc.property(
        printablesArb,
        sheetArb,
        fc.constantFrom('long', 'short' as const),
        (printables, sheet, flip) => {
          fc.pre(usable(sheet));
          for (const fronts of layOut(printables, sheet)) {
            const backs = backsFor(fronts, sheet.size, flip);
            // Turning the paper back over brings every back to its front.
            backsFor(backs, sheet.size, flip).forEach((again, i) => {
              expect(again.x).toBeCloseTo(fronts[i]!.x);
              expect(again.y).toBeCloseTo(fronts[i]!.y);
            });
            backs.forEach((back, i) => {
              const front = fronts[i]!;
              expect([back.w, back.h, back.item]).toEqual([front.w, front.h, front.item]);
              expect(back.x).toBeGreaterThanOrEqual(-EPSILON);
              expect(back.y).toBeGreaterThanOrEqual(-EPSILON);
              expect(back.x + back.w).toBeLessThanOrEqual(sheet.size[0] + EPSILON);
              expect(back.y + back.h).toBeLessThanOrEqual(sheet.size[1] + EPSILON);
            });
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});
