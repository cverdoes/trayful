// The sheets the print page shows: the chosen components laid out on the chosen paper.
import { sidesOf, type ComponentType } from '@trayful/formats/browser';
import { sizeOf } from '../render/geometry';
import { backsFor, layOut, oriented, type Placed } from './layout';
import { cropMarks, type Line } from './marks';
import { guidesFor, paperSize, type Guides, type PrintOptions } from './options';
import { PAPERS, type PaperSize } from './paper';
import type { Spec } from './selection';

export interface PrintItem {
  spec: Spec;
  type: ComponentType;
}

/** One sheet of paper's side: fronts face up, or the backs behind them. */
export interface PrintPage {
  face: 'up' | 'down';
  items: Placed<PrintItem>[];
  /** Crop marks, when they are the cut guides. */
  marks: Line[];
}

export interface PrintSheets {
  /** Width and height of every sheet in millimetres, as printed. */
  size: PaperSize;
  landscape: boolean;
  /** In printing order. */
  pages: PrintPage[];
  /** How many components were shrunk to fit the paper. */
  shrunk: number;
  /** The cut guides drawn. */
  guides: Guides;
}

/** Components with their types, kept together by type and then by deck, so a deck prints together. */
function printItems(
  specs: readonly Spec[],
  types: Readonly<Record<string, ComponentType>>,
): PrintItem[] {
  return specs
    .flatMap((spec) => {
      const type = types[spec.type];
      return type ? [{ spec, type }] : [];
    })
    .sort(
      (a, b) =>
        a.spec.type.localeCompare(b.spec.type) ||
        (a.spec.deck ?? '').localeCompare(b.spec.deck ?? ''),
    );
}

/** Lays out the fronts on the paper turned `landscape` or not. */
function frontsOn(items: readonly PrintItem[], options: PrintOptions, landscape: boolean) {
  const size = oriented(paperSize(options), landscape);
  const printables = items.map((item) => ({ item, size: sizeOf(item.type) }));
  const sheet = {
    size,
    margin: options.margin,
    bleed: options.bleed,
    marks: guidesFor(options) === 'marks',
  };
  return { size, landscape, fronts: layOut(printables, sheet) };
}

/**
 * The pages in printing order. With both sides, each sheet of fronts is followed by
 * its backs, so a printer printing on both sides puts every back behind its front;
 * a sheet with no two-sided component gets an empty back to keep the pairs in step.
 * Backs alone leave out the empty ones, for a sheet of backs printed on its own.
 */
function inPrintOrder(
  fronts: readonly Placed<PrintItem>[][],
  size: PaperSize,
  options: PrintOptions,
): PrintPage[] {
  const backs = fronts.map((page) =>
    backsFor(
      page.filter((placed) => sidesOf(placed.item.type) === 2),
      size,
      options.flip,
    ),
  );
  const marked = guidesFor(options) === 'marks';
  const page = (face: PrintPage['face']) => (items: Placed<PrintItem>[]) => ({
    face,
    items,
    marks: marked ? cropMarks(items, size, options.bleed) : [],
  });
  const up = page('up');
  const down = page('down');
  if (options.sides === 'backs') return backs.filter((items) => items.length > 0).map(down);
  const oneSided = backs.every((items) => items.length === 0);
  if (options.sides === 'fronts' || oneSided) return fronts.map(up);
  return fronts.flatMap((items, i) => [up(items), down(backs[i]!)]);
}

/**
 * The sheets for the chosen components. In `auto` orientation the paper is turned
 * whichever way takes fewer sheets, portrait when it makes no difference.
 */
export function printSheets(
  specs: readonly Spec[],
  types: Readonly<Record<string, ComponentType>>,
  options: PrintOptions,
): PrintSheets {
  const items = printItems(specs, types);
  const portrait = frontsOn(items, options, false);
  const landscape = frontsOn(items, options, true);
  const best =
    options.orientation === 'portrait' ||
    (options.orientation === 'auto' && portrait.fronts.length <= landscape.fronts.length)
      ? portrait
      : landscape;
  return {
    size: best.size,
    landscape: best.landscape,
    pages: inPrintOrder(best.fronts, best.size, options),
    shrunk: best.fronts.flat().filter((placed) => placed.scale < 1).length,
    guides: guidesFor(options),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The paper's name for the page's instructions: `Letter`, or `200 × 280 mm` for a custom size. */
function paperName(options: Pick<PrintOptions, 'paper' | 'custom'>): string {
  return options.paper === 'custom'
    ? `${options.custom.join(' × ')} mm paper`
    : PAPERS[options.paper].label;
}

/** How many sheets, and whether they print on both sides. */
function sheetsCount(fronts: number, backs: number, flip: PrintOptions['flip']): string {
  if (fronts && backs) {
    return `${plural(fronts, 'sheet')}, printed on both sides with the printer turning the paper on its ${flip} edge.`;
  }
  return fronts ? `${plural(fronts, 'page')}.` : `${plural(backs, 'page')} of backs.`;
}

/** What the page will print, and how to print it, in a sentence or three. */
export function sheetsSummary(sheets: PrintSheets, options: PrintOptions): string {
  if (sheets.pages.length === 0) return 'Nothing is chosen to print.';
  const fronts = sheets.pages.filter((page) => page.face === 'up').length;
  const what = sheetsCount(fronts, sheets.pages.length - fronts, options.flip);
  const orientation = sheets.landscape ? 'landscape' : 'portrait';
  const how = `Print at 100% scale on ${paperName(options)}, ${orientation}; choose “Save as PDF” to get a file.`;
  if (!sheets.shrunk) return `${what} ${how}`;
  const verb = sheets.shrunk === 1 ? 'is' : 'are';
  return `${what} ${how} ${plural(sheets.shrunk, 'component')} larger than the paper ${verb} shrunk to fit.`;
}
