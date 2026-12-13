import { describe, expect, it } from 'vitest';
import { layOut } from '../../src/print/layout';
import { cropMarks } from '../../src/print/marks';

const A4: [number, number] = [210, 297];
const cards = (n: number, size: [number, number] = [63, 88]) =>
  Array.from({ length: n }, (_, i) => ({ item: `card-${i}`, size }));
const sheet = (bleed: number) => ({ size: A4, margin: 6, bleed, marks: true });

describe('cropMarks', () => {
  it('marks every cut of a grid in the margins, stopping short of the paper edge', () => {
    const [page] = layOut(cards(2), sheet(0));
    const marks = cropMarks(page!, A4, 0);
    // Above: the three vertical cuts at 42, 105 and 168 mm, from 1 mm off the trim up to 2 mm from the edge.
    expect(marks.filter((m) => m.y1 === 5)).toEqual([
      { x1: 42, y1: 5, x2: 42, y2: 2 },
      { x1: 105, y1: 5, x2: 105, y2: 2 },
      { x1: 168, y1: 5, x2: 168, y2: 2 },
    ]);
    // Below, a full 4 mm.
    expect(marks.filter((m) => m.y1 === 95).map((m) => m.y2)).toEqual([99, 99, 99]);
    // Left and right, in line with the top and bottom cuts.
    expect(marks.filter((m) => m.x1 === 41)).toEqual([
      { x1: 41, y1: 6, x2: 37, y2: 6 },
      { x1: 41, y1: 94, x2: 37, y2: 94 },
    ]);
    expect(marks.filter((m) => m.x1 === 169).map((m) => m.x2)).toEqual([173, 173]);
    expect(marks).toHaveLength(10);
  });

  it('starts the marks outside the bleed', () => {
    const [page] = layOut(cards(1), sheet(3));
    const marks = cropMarks(page!, A4, 3);
    const top = marks.find((m) => m.x1 === m.x2 && m.y2 < m.y1)!;
    expect(top.y1).toBe(page![0]!.y - 3 - 1);
  });

  it('keeps the marks of grids above and below each other apart', () => {
    const [page] = layOut([...cards(1), ...cards(1, [20, 20])], sheet(0));
    const marks = cropMarks(page!, A4, 0);
    // The card ends at 94 mm and the coin starts at 104: their marks stop half a millimetre short of 99.
    expect(marks.filter((m) => m.y1 === 95).map((m) => m.y2)).toEqual([98.5, 98.5]);
    expect(marks.filter((m) => m.y1 === 103).map((m) => m.y2)).toEqual([99.5, 99.5]);
  });

  it('leaves out marks there is no margin for, rather than draw them over the picture', () => {
    const [page] = layOut(cards(1), { size: A4, margin: 0, bleed: 1, marks: true });
    const card = page![0]!;
    const vertical = cropMarks(page!, A4, 1).filter((m) => m.x1 === m.x2);
    // No room above the card, so only the marks below it are left.
    expect(vertical.every((m) => Math.min(m.y1, m.y2) >= card.y + card.h + 1 + 1)).toBe(true);
    expect(vertical).toHaveLength(2);
  });

  it('marks nothing on an empty sheet', () => {
    expect(cropMarks([], A4, 0)).toEqual([]);
  });
});
