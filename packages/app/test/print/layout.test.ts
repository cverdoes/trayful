import { describe, expect, it } from 'vitest';
import { backsFor, layOut, oriented } from '../../src/print/layout';

const A4: [number, number] = [210, 297];
const LETTER: [number, number] = [215.9, 279.4];
const plain = (size: [number, number], margin = 6) => ({ size, margin, bleed: 0, marks: false });
const cards = (n: number, size: [number, number] = [63, 88]) =>
  Array.from({ length: n }, (_, i) => ({ item: `card-${i}`, size }));

describe('layOut', () => {
  it('fits nine poker cards on A4 in a grid with shared cut lines, centred across the sheet', () => {
    const [page, ...rest] = layOut(cards(9), plain(A4));
    expect(rest).toEqual([]);
    expect(page!.map((p) => [p.x, p.y])).toEqual([
      [10.5, 6],
      [73.5, 6],
      [136.5, 6],
      [10.5, 94],
      [73.5, 94],
      [136.5, 94],
      [10.5, 182],
      [73.5, 182],
      [136.5, 182],
    ]);
  });

  it('fits nine poker cards on Letter with a 6 mm margin, but only six with 8 mm', () => {
    expect(layOut(cards(9), plain(LETTER))).toHaveLength(1);
    expect(layOut(cards(9), plain(LETTER, 8)).map((page) => page.length)).toEqual([6, 3]);
  });

  it('centres a short row by the columns it uses', () => {
    const [page] = layOut(cards(2), plain(A4));
    expect(page!.map((p) => p.x)).toEqual([42, 105]);
  });

  it('starts each size on its own row, a little apart from the one before', () => {
    const coins = cards(2, [20, 20]).map((c) => ({ ...c, item: `coin-${c.item}` }));
    const [page] = layOut([...cards(3), ...coins], plain(A4));
    expect(page!.slice(3).map((p) => [p.x, p.y])).toEqual([
      [85, 98],
      [105, 98],
    ]);
  });

  it('shrinks something larger than the paper onto a sheet of its own, in the middle', () => {
    const pages = layOut(
      [...cards(1), { item: 'board', size: [400, 400] }, ...cards(1)],
      plain(A4),
    );
    expect(pages).toHaveLength(3);
    const board = pages[1]![0]!;
    expect(board.scale).toBeCloseTo(198 / 400);
    expect(board.w).toBeCloseTo(198);
    expect(board.x).toBeCloseTo(6);
    expect(board.y).toBeCloseTo((297 - 198) / 2);
  });

  it('keeps a bleed around each card, so the bleeds of neighbours meet between their cuts', () => {
    const [page] = layOut(cards(9), { size: A4, margin: 6, bleed: 3, marks: false });
    // 69 × 94 mm cells: two across and three down.
    expect(page).toHaveLength(6);
    expect(page!.slice(0, 3).map((p) => [p.x, p.y, p.w])).toEqual([
      [39, 9, 63],
      [108, 9, 63],
      [39, 103, 63],
    ]);
  });

  it('numbers each grid on a sheet, and leaves room between grids for crop marks', () => {
    const coins = cards(1, [20, 20]);
    const [page] = layOut([...cards(1), ...coins], { size: A4, margin: 6, bleed: 0, marks: true });
    expect(page!.map((p) => [p.block, p.y])).toEqual([
      [0, 6],
      [1, 104],
    ]);
  });

  it('lays nothing out for nothing', () => {
    expect(layOut([], plain(A4))).toEqual([]);
  });
});

describe('oriented', () => {
  it('turns the paper on its side for landscape', () => {
    expect(oriented(A4, true)).toEqual([297, 210]);
    expect(oriented([297, 210], false)).toEqual(A4);
  });
});

describe('backsFor', () => {
  const [page] = layOut(cards(1), plain(A4));
  const front = page![0]!;

  it('mirrors left and right for a portrait sheet turned on its long edge', () => {
    const [back] = backsFor([{ ...front, x: 10 }], A4, 'long');
    expect([back!.x, back!.y]).toEqual([210 - 10 - 63, front.y]);
  });

  it('mirrors top and bottom for a portrait sheet turned on its short edge', () => {
    const [back] = backsFor([front], A4, 'short');
    expect([back!.x, back!.y]).toEqual([front.x, 297 - front.y - 88]);
  });

  it('mirrors top and bottom for a landscape sheet turned on its long edge', () => {
    const [back] = backsFor([front], [297, 210], 'long');
    expect(back!.y).toBe(210 - front.y - 88);
  });
});
