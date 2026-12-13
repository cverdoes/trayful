// Crop marks: short lines in the margins around each grid, in line with every cut.
import { MARK_ROOM, type Placed } from './layout';
import type { PaperSize } from './paper';

/** A line on the sheet, from (x1, y1) to (x2, y2), in millimetres. */
export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The gap between the bleed and a mark, so cutting along the mark never shows it. */
const MARK_GAP = 1;
const MARK_LENGTH = MARK_ROOM - MARK_GAP;
/** Nearest a mark comes to the paper's edge, where many printers cannot print. */
const EDGE = 2;
/** A mark shorter than this is no help in lining up a ruler, so it is left out. */
const SHORTEST = 1;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Every distinct value, in order; values a hair apart are the same cut. */
function cuts(values: number[]): number[] {
  return [...new Set(values.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
}

function blocksOf<T>(items: readonly Placed<T>[]): Placed<T>[][] {
  const blocks = new Map<number, Placed<T>[]>();
  for (const item of items) {
    const block = blocks.get(item.block);
    if (block) block.push(item);
    else blocks.set(item.block, [item]);
  }
  return [...blocks.values()];
}

/** The box a grid covers on paper, bleed included. */
function bleedBox<T>(items: readonly Placed<T>[], bleed: number): Box {
  return {
    left: Math.min(...items.map((i) => i.x)) - bleed,
    top: Math.min(...items.map((i) => i.y)) - bleed,
    right: Math.max(...items.map((i) => i.x + i.w)) + bleed,
    bottom: Math.max(...items.map((i) => i.y + i.h)) + bleed,
  };
}

/**
 * Where marks above and below a grid may reach: the paper's edge, or just short of
 * halfway to the next grid up or down, so its marks never run into that grid's.
 */
function reach(box: Box, others: readonly Box[], height: number): [number, number] {
  const halfway = (a: number, b: number) => (a + b) / 2;
  const above = others
    .filter((o) => o.bottom <= box.top)
    .map((o) => halfway(o.bottom, box.top) + MARK_GAP / 2);
  const below = others
    .filter((o) => o.top >= box.bottom)
    .map((o) => halfway(o.top, box.bottom) - MARK_GAP / 2);
  return [Math.max(EDGE, ...above), Math.min(height - EDGE, ...below)];
}

/**
 * A mark from `from` outward to `limit`, at most `MARK_LENGTH` long, or none when too
 * short. `direction` is outward: 1 down or right, -1 up or left. With a margin
 * narrower than the paper's unprintable edge, `limit` lies inside the grid, and there
 * is no room for a mark.
 */
function span(from: number, limit: number, direction: 1 | -1): [number, number] | undefined {
  if (Math.sign(limit - from) !== direction) return undefined;
  const start = from + direction * MARK_GAP;
  const end =
    direction > 0 ? Math.min(limit, start + MARK_LENGTH) : Math.max(limit, start - MARK_LENGTH);
  return Math.abs(end - start) >= SHORTEST ? [start, end] : undefined;
}

/**
 * Crop marks for one side of a sheet: for each grid, a mark above and below it in
 * line with every vertical cut, and one to the left and right in line with every
 * horizontal cut, just outside its bleed.
 */
export function cropMarks<T>(items: readonly Placed<T>[], size: PaperSize, bleed: number): Line[] {
  const blocks = blocksOf(items);
  const boxes = blocks.map((block) => bleedBox(block, bleed));
  return blocks.flatMap((block, i) => {
    const box = boxes[i]!;
    const [top, bottom] = reach(
      box,
      boxes.filter((_, j) => j !== i),
      size[1],
    );
    const xs = cuts(block.flatMap((item) => [item.x, item.x + item.w]));
    const ys = cuts(block.flatMap((item) => [item.y, item.y + item.h]));
    const lines: Line[] = [];
    for (const [y1, y2] of [span(box.top, top, -1), span(box.bottom, bottom, 1)].filter(
      (s) => s !== undefined,
    )) {
      lines.push(...xs.map((x) => ({ x1: x, y1, x2: x, y2 })));
    }
    for (const [x1, x2] of [span(box.left, EDGE, -1), span(box.right, size[0] - EDGE, 1)].filter(
      (s) => s !== undefined,
    )) {
      lines.push(...ys.map((y) => ({ x1, y1: y, x2, y2: y })));
    }
    return lines;
  });
}
