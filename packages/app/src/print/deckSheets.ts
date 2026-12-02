// Tabletop Simulator deck sheets: which cards make a deck, how they fit on grid images,
// and the notes for loading them. Tabletop Simulator reads a deck from one picture holding
// a grid of card faces, at most 10 across and 7 down, whose last cell is the picture it
// shows for a hidden card; so a sheet holds at most 69 cards.
import { isStackable, sidesOf, type ComponentType } from '@trayful/formats/browser';
import { sizeOf } from '../render/geometry';
import { isChosen, type Design } from './selection';

const MAX_COLUMNS = 10;
const MAX_ROWS = 7;
/** Every cell but the last, which holds the hidden card. */
export const MAX_CARDS = MAX_COLUMNS * MAX_ROWS - 1;
/** Tabletop Simulator's advice for the largest picture, in pixels a side. */
const MAX_PIXELS = 4096;
/** No sharper than this, so a small deck does not make a needlessly large file. */
const MAX_DPI = 300;

/** The cards of one deck, all of one component, every copy in inventory order. */
export interface Deck {
  /** Its name in file names: the inventory's deck, or the component's id. */
  name: string;
  type: ComponentType;
  /** One entry for each card, so a design with three copies is here three times. */
  cards: Design[];
}

/** A name made safe for a file: letters, digits, `-` and `_`. */
function fileStem(name: string): string {
  const parts = name
    .replaceAll(/[^\w-]/g, '-')
    .split('-')
    .filter(Boolean);
  return parts.join('-') || 'deck';
}

/**
 * The chosen cards in decks. A card is a stackable component with two sides. Cards
 * go in their inventory deck, or with the others of their component when they have
 * none; a deck of more than one component splits by component, since every cell of
 * a sheet is one size.
 */
export function decksOf(
  designs: readonly Design[],
  types: Readonly<Record<string, ComponentType>>,
  only: readonly string[] | undefined,
): Deck[] {
  const decks = new Map<string, { deck?: string; type: ComponentType; cards: Design[] }>();
  for (const design of designs) {
    const type = types[design.type];
    if (!type || !isStackable(type) || sidesOf(type) !== 2 || !isChosen(design, only)) continue;
    const key = JSON.stringify([design.deck ?? null, type.id]);
    const deck = decks.get(key) ?? { deck: design.deck, type, cards: [] };
    deck.cards.push(...design.copies.map(() => design));
    decks.set(key, deck);
  }
  const all = [...decks.values()];
  const typesIn = (deck: string) => all.filter((d) => d.deck === deck).length;
  return all.map(({ deck, type, cards }) => {
    let name = deck ?? type.id;
    if (deck !== undefined && typesIn(deck) > 1) name = `${deck}-${type.id}`;
    return { name: fileStem(name), type, cards };
  });
}

export interface Grid {
  columns: number;
  rows: number;
}

/** The smallest grid for `cards` cards and the hidden one: 10 across, or fewer for a small deck, and at least 2 × 2. */
export function gridFor(cards: number): Grid {
  const cells = cards + 1;
  const columns = Math.max(2, Math.min(MAX_COLUMNS, cells));
  return { columns, rows: Math.max(2, Math.ceil(cells / columns)) };
}

/** Pixels for one cell: the most that keeps the sheet within 4096 pixels a side and 300 dpi. */
export function cellSize(grid: Grid, [width, height]: [number, number]): [number, number] {
  const perMm = Math.min(
    MAX_PIXELS / (grid.columns * width),
    MAX_PIXELS / (grid.rows * height),
    MAX_DPI / 25.4,
  );
  return [Math.floor(width * perMm), Math.floor(height * perMm)];
}

/** One picture of card faces to load as a Tabletop Simulator deck. */
export interface DeckSheet {
  /** File name without `.png`. */
  name: string;
  deck: Deck;
  cards: Design[];
  grid: Grid;
  /** Pixels for one cell, width and height. */
  cell: [number, number];
}

/** The sheets for some decks: as many as each deck needs at 69 cards a sheet, numbered when more than one. */
export function deckSheets(decks: readonly Deck[]): DeckSheet[] {
  return decks.flatMap((deck) => {
    const count = Math.ceil(deck.cards.length / MAX_CARDS);
    return Array.from({ length: count }, (_, i) => {
      const cards = deck.cards.slice(i * MAX_CARDS, (i + 1) * MAX_CARDS);
      const grid = gridFor(cards.length);
      return {
        name: count > 1 ? `${deck.name}-${i + 1}` : deck.name,
        deck,
        cards,
        grid,
        cell: cellSize(grid, sizeOf(deck.type)),
      };
    });
  });
}

/** The file holding a sheet's backs: the deck's one back when all are alike, else a sheet of backs. */
export function backFile(sheet: DeckSheet, sharedBack: boolean): string {
  return sharedBack ? `${sheet.deck.name}-back.png` : `${sheet.name}-backs.png`;
}

/** What to type into Tabletop Simulator's Custom Deck dialog for each sheet. */
export function loadingNotes(
  project: string,
  sheets: readonly DeckSheet[],
  sharedBack: (deck: Deck) => boolean,
): string {
  const lines = sheets.map((sheet) => {
    const shared = sharedBack(sheet.deck);
    return [
      `${sheet.name}.png`,
      `  Face: ${sheet.name}.png`,
      `  Unique Backs: ${shared ? 'off' : 'on'}`,
      `  Back: ${backFile(sheet, shared)}`,
      `  Width: ${sheet.grid.columns}`,
      `  Height: ${sheet.grid.rows}`,
      `  Number: ${sheet.cards.length}`,
      `  Sideways: ${sizeOf(sheet.deck.type)[0] > sizeOf(sheet.deck.type)[1] ? 'on' : 'off'}`,
      '',
    ].join('\n');
  });
  return [
    `Tabletop Simulator deck sheets for ${project}, made by Trayful.`,
    '',
    'In Tabletop Simulator, choose Objects, Components, Custom, Deck, place the deck,',
    'and fill in its dialog for each sheet as below. Upload the pictures to Steam Cloud',
    'there, or other players will not see them.',
    '',
    ...lines,
  ].join('\n');
}
