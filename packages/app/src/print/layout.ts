// Laying components out on sheets of paper: real size, in grids that share cut lines.
import type { FlipEdge } from './options';
import type { PaperSize } from './paper';

/** Something to print, with its width and height in millimetres. */
export interface Printable<T> {
  item: T;
  size: [number, number];
}

/** A printable on a sheet: its top left corner from the sheet's top left, in millimetres. */
export interface Placed<T> {
  item: T;
  x: number;
  y: number;
  /** Width and height on paper, after `scale`. */
  w: number;
  h: number;
  /** Below 1 when the item is larger than the printable area. */
  scale: number;
}

export interface Sheet {
  /** Width and height in millimetres, as printed. */
  size: PaperSize;
  margin: number;
}

/** Space between groups of different sizes, so their cut lines are not mistaken for each other. */
const GROUP_GAP = 4;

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
  /** Where the next group may start: the bottom of what is on the page so far. */
  private bottom: number;

  constructor(private readonly sheet: Sheet) {
    this.bottom = sheet.margin;
  }

  private get area(): [number, number] {
    const { size, margin } = this.sheet;
    return [size[0] - 2 * margin, size[1] - 2 * margin];
  }

  fits([w, h]: [number, number]): boolean {
    const [areaW, areaH] = this.area;
    return w <= areaW && h <= areaH;
  }

  newPage(): void {
    if (this.page.length) this.pages.push(this.page);
    this.page = [];
    this.bottom = this.sheet.margin;
  }

  /** Something too large for the paper: shrunk onto a sheet of its own, in the middle. */
  addShrunk({ item, size: [w, h] }: Printable<T>): void {
    const [areaW, areaH] = this.area;
    const scale = Math.min(areaW / w, areaH / h);
    const [pageW, pageH] = this.sheet.size;
    this.newPage();
    this.page.push({
      item,
      w: w * scale,
      h: h * scale,
      x: (pageW - w * scale) / 2,
      y: (pageH - h * scale) / 2,
      scale,
    });
    this.newPage();
  }

  /** Items of one size in rows with no gap between them, the grid centred across the sheet. */
  addGrid(group: readonly Printable<T>[]): void {
    const [w, h] = group[0]!.size;
    const columns = Math.min(group.length, Math.floor(this.area[0] / w));
    const left = (this.sheet.size[0] - columns * w) / 2;
    const bottomEdge = this.sheet.size[1] - this.sheet.margin;
    let y = this.page.length ? this.bottom + GROUP_GAP : this.bottom;
    group.forEach(({ item }, i) => {
      const column = i % columns;
      if (i > 0 && column === 0) y += h;
      if (y + h > bottomEdge) {
        this.newPage();
        y = this.sheet.margin;
      }
      this.page.push({ item, x: left + column * w, y, w, h, scale: 1 });
      this.bottom = y + h;
    });
  }
}

/**
 * Lays printables out on sheets in the order given. Items of the same size sit in a
 * grid with no gap, so neighbours share one cut; anything larger than the printable
 * area is shrunk to fit a sheet of its own.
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
