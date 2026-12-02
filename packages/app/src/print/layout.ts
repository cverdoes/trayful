// Laying components out on sheets of paper: real size, in grids that share cut lines.
import type { FlipEdge } from './options';
import type { PaperSize } from './paper';

/** Something to print, with its width and height in millimetres. */
export interface Printable<T> {
  item: T;
  size: [number, number];
}

/**
 * A printable on a sheet, by its trim box: where it is cut out. Its top left corner is
 * measured from the sheet's top left, in millimetres. The bleed lies around the trim box.
 */
export interface Placed<T> {
  item: T;
  x: number;
  y: number;
  /** Width and height on paper, after `scale`. */
  w: number;
  h: number;
  /** Below 1 when the item is larger than the printable area. */
  scale: number;
  /** Which grid on its sheet it belongs to, counting from 0; crop marks go around each grid. */
  block: number;
}

export interface Sheet {
  /** Width and height in millimetres, as printed. */
  size: PaperSize;
  margin: number;
  /** How far each item's picture runs past its cut, in millimetres, so a cut a little off shows no paper. */
  bleed: number;
  /** Whether to leave room around each grid for crop marks. */
  marks: boolean;
}

/** Space between grids of different sizes, so their cut lines are not mistaken for each other. */
const GROUP_GAP = 4;
/** Room a crop mark takes beyond the bleed: a gap of 1 mm, then the 4 mm mark. */
export const MARK_ROOM = 5;

/** Consecutive printables of the same size, which share one grid. */
function groupsBySize<T>(printables: readonly Printable<T>[]): Printable<T>[][] {
  const groups: Printable<T>[][] = [];
  for (const printable of printables) {
    const last = groups.at(-1);
    const [w, h] = printable.size;
    if (last?.[0]?.size[0] === w && last[0].size[1] === h) last.push(printable);
    else groups.push([printable]);
  }
  return groups;
}

/** Fills sheets one item at a time, starting a new sheet when one is full. */
class Sheets<T> {
  readonly pages: Placed<T>[][] = [];
  private page: Placed<T>[] = [];
  /** The grid being filled on this page. */
  private block = -1;
  /** Where the next group may start: the bottom of what is on the page so far. */
  private bottom: number;

  constructor(private readonly sheet: Sheet) {
    this.bottom = sheet.margin;
  }

  private get area(): [number, number] {
    const { size, margin } = this.sheet;
    return [size[0] - 2 * margin, size[1] - 2 * margin];
  }

  /** An item's cell: its size with the bleed on every side. */
  private cell([w, h]: [number, number]): [number, number] {
    const bleed = 2 * this.sheet.bleed;
    return [w + bleed, h + bleed];
  }

  fits(size: [number, number]): boolean {
    const [cellW, cellH] = this.cell(size);
    const [areaW, areaH] = this.area;
    return cellW <= areaW && cellH <= areaH;
  }

  newPage(): void {
    if (this.page.length) this.pages.push(this.page);
    this.page = [];
    this.bottom = this.sheet.margin;
    this.block = -1;
  }

  /** Something too large for the paper: shrunk onto a sheet of its own, in the middle. */
  addShrunk({ item, size: [w, h] }: Printable<T>): void {
    const [areaW, areaH] = this.area;
    const bleed = 2 * this.sheet.bleed;
    const scale = Math.min((areaW - bleed) / w, (areaH - bleed) / h);
    const [pageW, pageH] = this.sheet.size;
    this.newPage();
    this.page.push({
      item,
      w: w * scale,
      h: h * scale,
      x: (pageW - w * scale) / 2,
      y: (pageH - h * scale) / 2,
      scale,
      block: 0,
    });
    this.newPage();
  }

  /**
   * Items of one size in rows, the grid centred across the sheet. Their cells touch,
   * so without bleed neighbours share one cut; with it, their bleeds meet between the cuts.
   */
  addGrid(group: readonly Printable<T>[]): void {
    const [w, h] = group[0]!.size;
    const [cellW, cellH] = this.cell([w, h]);
    const { bleed, margin, marks, size } = this.sheet;
    const columns = Math.min(group.length, Math.floor(this.area[0] / cellW));
    const left = (size[0] - columns * cellW) / 2;
    const bottomEdge = size[1] - margin;
    const gap = marks ? 2 * MARK_ROOM : GROUP_GAP;
    let y = this.page.length ? this.bottom + gap : this.bottom;
    this.block++;
    group.forEach(({ item }, i) => {
      const column = i % columns;
      if (i > 0 && column === 0) y += cellH;
      if (y + cellH > bottomEdge) {
        this.newPage();
        this.block = 0;
        y = margin;
      }
      const x = left + column * cellW + bleed;
      this.page.push({ item, x, y: y + bleed, w, h, scale: 1, block: this.block });
      this.bottom = y + cellH;
    });
  }
}

/**
 * Lays printables out on sheets in the order given. Items of the same size sit in a
 * grid, so neighbours share one cut when there is no bleed; anything larger than the
 * printable area is shrunk to fit a sheet of its own. The margin holds everything,
 * bleed included; crop marks reach into it.
 */
export function layOut<T>(printables: readonly Printable<T>[], sheet: Sheet): Placed<T>[][] {
  const sheets = new Sheets<T>(sheet);
  for (const group of groupsBySize(printables)) {
    if (sheets.fits(group[0]!.size)) sheets.addGrid(group);
    else for (const printable of group) sheets.addShrunk(printable);
  }
  sheets.newPage();
  return sheets.pages;
}

/** The sheet turned on its side when `landscape`. */
export function oriented(size: PaperSize, landscape: boolean): PaperSize {
  const [short, long] = [Math.min(...size), Math.max(...size)];
  return landscape ? [long, short] : [short, long];
}

/**
 * The backs for a sheet of fronts, placed so that each lands behind its front when
 * the printer turns the paper over `flip`. Turning over a vertical edge mirrors left
 * and right; turning over a horizontal one mirrors top and bottom. The long edge of
 * a portrait sheet is vertical, of a landscape sheet horizontal.
 */
export function backsFor<T>(
  fronts: readonly Placed<T>[],
  size: PaperSize,
  flip: FlipEdge,
): Placed<T>[] {
  const portrait = size[0] <= size[1];
  const aroundVertical = (flip === 'long') === portrait;
  return fronts.map((front) =>
    aroundVertical
      ? { ...front, x: size[0] - front.x - front.w }
      : { ...front, y: size[1] - front.y - front.h },
  );
}
