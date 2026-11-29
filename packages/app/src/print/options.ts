// What the print page prints and on which paper: kept in its address, so a link opens a page
// that is ready to print, and remembered per project in this browser.
import { likelyPaper, PAPERS, type PaperName, type PaperSize } from './paper';

export type Orientation = 'auto' | 'portrait' | 'landscape';
/** The edge the printer turns the paper over when it prints on both sides. */
export type FlipEdge = 'long' | 'short';
/** Every copy in the box, or one of each design. */
export type Copies = 'every' | 'designs';
export type Sides = 'both' | 'fronts' | 'backs';

export interface PrintOptions {
  paper: PaperName;
  /** Width and height in millimetres when `paper` is `custom`. */
  custom: PaperSize;
  orientation: Orientation;
  /** Space left blank around the edge of each sheet, in millimetres. */
  margin: number;
  flip: FlipEdge;
  copies: Copies;
  sides: Sides;
  /** Design ids, component ids and deck names to print; everything when absent. */
  only?: string[];
}

const ORIENTATIONS: readonly Orientation[] = ['auto', 'portrait', 'landscape'];
const FLIPS: readonly FlipEdge[] = ['long', 'short'];
const COPIES: readonly Copies[] = ['every', 'designs'];
const SIDES: readonly Sides[] = ['both', 'fronts', 'backs'];
const PAPER_NAMES = Object.keys(PAPERS) as Exclude<PaperName, 'custom'>[];

/** Within what home printers reach, and enough for crop marks. */
const DEFAULT_MARGIN = 6;
/** Wider than this leaves little room on any paper. */
export const MAX_MARGIN = 50;
/** The smallest and largest custom paper side, in millimetres. */
export const CUSTOM_PAPER: readonly [number, number] = [20, 2000];

export function defaultOptions(languages: readonly string[]): PrintOptions {
  return {
    paper: likelyPaper(languages),
    custom: PAPERS.a4.size,
    orientation: 'auto',
    margin: DEFAULT_MARGIN,
    flip: 'long',
    copies: 'every',
    sides: 'both',
  };
}

/** The paper's width and height in millimetres, portrait. */
export function paperSize(options: Pick<PrintOptions, 'paper' | 'custom'>): PaperSize {
  return options.paper === 'custom' ? options.custom : PAPERS[options.paper].size;
}

function oneOf<T extends string>(choices: readonly T[], value: string | null): T | undefined {
  return choices.find((choice) => choice === value);
}

/** `a4`, `letter`…, or a custom size written `200x280`. */
function readPaper(value: string | null): Pick<PrintOptions, 'paper' | 'custom'> | undefined {
  const named = oneOf(PAPER_NAMES, value);
  if (named) return { paper: named, custom: PAPERS[named].size };
  const custom = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(value ?? '');
  if (!custom) return undefined;
  const size: PaperSize = [Number(custom[1]), Number(custom[2])];
  return size.every((n) => n >= CUSTOM_PAPER[0] && n <= CUSTOM_PAPER[1])
    ? { paper: 'custom', custom: size }
    : undefined;
}

function readMargin(value: string | null): number | undefined {
  const margin = value === null || value === '' ? Number.NaN : Number(value);
  return margin >= 0 && margin <= MAX_MARGIN ? margin : undefined;
}

/**
 * The options an address asks for, on top of `fallback`. Values it does not
 * understand are ignored rather than refused, so an old or mistyped link still opens.
 */
export function readOptions(params: URLSearchParams, fallback: PrintOptions): PrintOptions {
  const only = params.get('only');
  return {
    ...fallback,
    ...readPaper(params.get('paper')),
    orientation: oneOf(ORIENTATIONS, params.get('orientation')) ?? fallback.orientation,
    margin: readMargin(params.get('margin')) ?? fallback.margin,
    flip: oneOf(FLIPS, params.get('flip')) ?? fallback.flip,
    copies: oneOf(COPIES, params.get('copies')) ?? fallback.copies,
    sides: oneOf(SIDES, params.get('sides')) ?? fallback.sides,
    only: only === null ? fallback.only : only.split(',').filter(Boolean),
  };
}

/** Writes the options into an address's parameters, leaving out those at their default. */
export function writeOptions(
  params: URLSearchParams,
  options: PrintOptions,
  defaults: PrintOptions,
): void {
  const paperParam = (o: PrintOptions) => (o.paper === 'custom' ? o.custom.join('x') : o.paper);
  const values: [key: string, value: string, byDefault: string][] = [
    ['paper', paperParam(options), paperParam(defaults)],
    ['orientation', options.orientation, defaults.orientation],
    ['margin', String(options.margin), String(defaults.margin)],
    ['flip', options.flip, defaults.flip],
    ['copies', options.copies, defaults.copies],
    ['sides', options.sides, defaults.sides],
    ['only', options.only?.join(',') ?? '', ''],
  ];
  for (const [key, value, byDefault] of values) {
    if (value === byDefault) params.delete(key);
    else params.set(key, value);
  }
}

const STORAGE_PREFIX = 'trayful.print:';

/**
 * The options for a project's print page: the address's, then those this browser
 * used for the project last time, then the defaults. What to print is not
 * remembered, since it is usually a one-off, such as a reprint of changed cards.
 */
export function loadOptions(project: string, search: string, defaults: PrintOptions): PrintOptions {
  let saved = defaults;
  try {
    const stored = localStorage.getItem(STORAGE_PREFIX + project);
    if (stored) saved = { ...readOptions(new URLSearchParams(stored), defaults), only: undefined };
  } catch {
    // Without storage, the page starts from the defaults.
  }
  return readOptions(new URLSearchParams(search), saved);
}

/** Remembers the options for the project in this browser, except what to print. */
export function saveOptions(project: string, options: PrintOptions, defaults: PrintOptions): void {
  const params = new URLSearchParams();
  writeOptions(params, { ...options, only: undefined }, defaults);
  try {
    localStorage.setItem(STORAGE_PREFIX + project, params.toString());
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
}
