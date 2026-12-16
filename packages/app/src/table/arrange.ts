// Lining up, spacing out and laying out the selected pieces, as one move each: the
// positions are worked out here and sent as one `arrange` command, undone in one step.
import { surfaceOf, type Command, type TableObject, type TableContents } from '@trayful/core';
import { bounds, type Types } from '../render/geometry';

/** The ways to arrange a selection. */
export type Arrangement =
  'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down' | 'grid';

/** Room between pieces laid out in a grid, in millimetres. */
const GRID_GAP = 5;

/** A selected object, with its box on the table. */
interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The objects a selection can arrange: unlocked, on the table and all on one surface,
 * at least two of them, or three to space out evenly. Undefined when it cannot.
 */
export function arrangeable(
  table: TableContents,
  types: Types,
  ids: readonly string[],
): Placed[] | undefined {
  const objects = ids
    .map((id) => table.objects[id])
    .filter((o): o is TableObject => o !== undefined && free(o));
  if (objects.length < 2 || objects.length !== ids.length) return undefined;
  const surface = surfaceOf(objects[0]!);
  if (objects.some((o) => surfaceOf(o) !== surface)) return undefined;
  return objects.map((o) => ({ id: o.id, ...bounds(table, types, o) }));
}

/** Whether an object lies loose on the table: not locked, in a pile, a bag or a hand. */
function free(object: TableObject): boolean {
  if (object.locked) return false;
  return object.kind === 'stack' || (!object.parent && !object.bag && !object.hand);
}

/** The command that arranges the objects, or nothing when they would not move. */
export function arrangeCommand(placed: readonly Placed[], how: Arrangement): Command | undefined {
  const at = positions(placed, how);
  const moved = placed.some((p, i) => {
    const [x, y] = at[i]!;
    return Math.abs(x - (p.x + p.w / 2)) > 0.05 || Math.abs(y - (p.y + p.h / 2)) > 0.05;
  });
  return moved ? { type: 'arrange', ids: placed.map((p) => p.id), at } : undefined;
}

/** Where the middle of each object goes, in the order given. */
export function positions(placed: readonly Placed[], how: Arrangement): [number, number][] {
  const x0 = Math.min(...placed.map((p) => p.x));
  const y0 = Math.min(...placed.map((p) => p.y));
  const x1 = Math.max(...placed.map((p) => p.x + p.w));
  const y1 = Math.max(...placed.map((p) => p.y + p.h));
  const mid = (p: Placed): [number, number] => [p.x + p.w / 2, p.y + p.h / 2];
  const edge: Record<string, (p: Placed) => [number, number]> = {
    left: (p) => [x0 + p.w / 2, mid(p)[1]],
    centre: (p) => [(x0 + x1) / 2, mid(p)[1]],
    right: (p) => [x1 - p.w / 2, mid(p)[1]],
    top: (p) => [mid(p)[0], y0 + p.h / 2],
    middle: (p) => [mid(p)[0], (y0 + y1) / 2],
    bottom: (p) => [mid(p)[0], y1 - p.h / 2],
  };
  const along = edge[how];
  if (along) return placed.map((p) => rounded(along(p)));
  if (how === 'grid') return grid(placed, x0, y0);
  return spaced(
    placed,
    how === 'across' ? 0 : 1,
    how === 'across' ? x0 : y0,
    how === 'across' ? x1 : y1,
  );
}

/**
 * Spaces objects out evenly along one axis (0 across, 1 down) between the outer edges
 * of the first and last, keeping their order; the other axis stays as it is.
 */
function spaced(
  placed: readonly Placed[],
  axis: 0 | 1,
  from: number,
  to: number,
): [number, number][] {
  const size = (p: Placed) => (axis === 0 ? p.w : p.h);
  const start = (p: Placed) => (axis === 0 ? p.x : p.y);
  const order = placed.toSorted((a, b) => start(a) - start(b));
  const total = order.reduce((sum, p) => sum + size(p), 0);
  const gap = Math.max(0, (to - from - total) / (order.length - 1));
  const centres = new Map<string, number>();
  let at = from;
  for (const p of order) {
    centres.set(p.id, at + size(p) / 2);
    at += size(p) + gap;
  }
  return placed.map((p) => {
    const centre = centres.get(p.id)!;
    return rounded(axis === 0 ? [centre, p.y + p.h / 2] : [p.x + p.w / 2, centre]);
  });
}

/**
 * Lays objects out in rows from the top left of where they are, in reading order, as
 * near square as it goes, each in a cell as big as the biggest object.
 */
function grid(placed: readonly Placed[], x0: number, y0: number): [number, number][] {
  const columns = Math.ceil(Math.sqrt(placed.length));
  const cellW = Math.max(...placed.map((p) => p.w)) + GRID_GAP;
  const cellH = Math.max(...placed.map((p) => p.h)) + GRID_GAP;
  const order = placed.toSorted((a, b) => a.y - b.y || a.x - b.x);
  const cell = new Map(order.map((p, i) => [p.id, i]));
  return placed.map((p) => {
    const i = cell.get(p.id)!;
    return rounded([
      x0 + (i % columns) * cellW + (cellW - GRID_GAP) / 2,
      y0 + Math.floor(i / columns) * cellH + (cellH - GRID_GAP) / 2,
    ]);
  });
}

function rounded([x, y]: [number, number]): [number, number] {
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}
