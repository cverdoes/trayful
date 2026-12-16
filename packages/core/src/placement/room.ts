// Where something can go in a free area without covering what already lies there.
import type { Vec2 } from '@trayful/formats/browser';
import { boundsOf, type Bounds } from '../table/layout.js';
import { occupants, toLocal, toTable, type SnapSpot } from './snap.js';
import type { Catalog, TableContents } from '../table/state.js';
import { objectsOn } from '../table/surfaces.js';

/** Space kept between things placed side by side in an area, in millimetres. */
const GAP = 2;

/** What is to go into an area: its size, and the objects that are moving and so do not count. */
export interface Newcomer {
  size: Vec2;
  ignore: ReadonlySet<string>;
}

/**
 * Where something of `size` can go in a free area without overlapping what
 * already lies there: the middle when it is clear, else the clear place nearest
 * the middle, either right beside something already there or on a grid of its
 * own size laid out from the middle. The middle again when the area is full.
 */
export function roomIn(
  state: TableContents,
  catalog: Catalog,
  area: SnapSpot,
  { size, ignore }: Newcomer,
): Vec2 {
  const areaSize = area.area!;
  const taken = occupants(state, area.ref)
    .filter((o) => !ignore.has(o.id))
    .map((o) => boundsOf(state, catalog, [o]));
  const fits = (pos: Vec2) => {
    const [x, y] = toLocal(area, areaSize, pos);
    return (
      x - size[0] / 2 >= -EPSILON &&
      x + size[0] / 2 <= areaSize[0] + EPSILON &&
      y - size[1] / 2 >= -EPSILON &&
      y + size[1] / 2 <= areaSize[1] + EPSILON
    );
  };
  const clear = (pos: Vec2) => taken.every((box) => !overlaps(box, boxAround(pos, size)));
  const grid = placesIn(areaSize, size).map((local) => toTable(area, areaSize, local));
  const beside = taken.flatMap((box) => besideBox(box, size)).filter(fits);
  const distance = ([x, y]: Vec2) => (x - area.pos[0]) ** 2 + (y - area.pos[1]) ** 2;
  const free = [area.pos, ...beside, ...grid]
    .map(roundPos)
    .sort((p, q) => distance(p) - distance(q) || p[1] - q[1] || p[0] - q[0])
    .find(clear);
  return free ?? area.pos;
}

/** Leeway for rounding when checking that something fits in an area, in millimetres. */
const EPSILON = 0.01;

/** The places just left of, right of, above and below a box, a gap away and centred on it. */
function besideBox(box: Bounds, [w, h]: Vec2): Vec2[] {
  const [cx, cy] = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
  return [
    [box.x0 - GAP - w / 2, cy],
    [box.x1 + GAP + w / 2, cy],
    [cx, box.y0 - GAP - h / 2],
    [cx, box.y1 + GAP + h / 2],
  ];
}

/**
 * The places, in the area's own coordinates, where something of `size` fits
 * whole on a grid of its own size (plus a gap) centred on the area's middle.
 */
function placesIn([areaWidth, areaHeight]: Vec2, [w, h]: Vec2): Vec2[] {
  const along = (length: number, step: number): number[] => {
    const reach = Math.max(0, Math.floor((length - step + GAP) / 2 / step));
    return Array.from({ length: 2 * reach + 1 }, (_, i) => length / 2 + (i - reach) * step);
  };
  const xs = along(areaWidth, w + GAP);
  return along(areaHeight, h + GAP).flatMap((y) => xs.map((x): Vec2 => [x, y]));
}

/** Space left between what lies on a surface and something put there without a position. */
const SURFACE_GAP = 10;

/**
 * Where something of `size` can go on a surface without covering what lies there:
 * the surface's origin when nothing does, else just below everything, at the left.
 */
export function roomOn(
  state: TableContents,
  catalog: Catalog,
  surface: string,
  { size, ignore }: Newcomer,
): Vec2 {
  const there = objectsOn(state, surface).filter((o) => !ignore.has(o.id));
  if (there.length === 0) return [0, 0];
  const box = boundsOf(state, catalog, there);
  return roundPos([box.x0 + size[0] / 2, box.y1 + SURFACE_GAP + size[1] / 2]);
}

function boxAround([x, y]: Vec2, [w, h]: Vec2): Bounds {
  return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
}

/** Whether two boxes overlap; boxes that only touch do not. */
function overlaps(a: Bounds, b: Bounds): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** A position to a tenth of a millimetre, so things that have settled stay put. */
export function roundPos([x, y]: Vec2): Vec2 {
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}
