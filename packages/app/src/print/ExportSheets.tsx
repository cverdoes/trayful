// Export deck sheets: the chosen cards on grid pictures that Tabletop Simulator loads as decks.
import type { Assets } from '@trayful/formats/browser';
import { sizeOf } from '../render/geometry';
import { PX } from './ComponentPicture';
import { pngOf, type Picture } from './DrawPictures';
import { ExportDialog, type ExportRun } from './ExportDialog';
import { backFile, deckSheets, loadingNotes, type Deck, type DeckSheet } from './deckSheets';
import type { Design } from './selection';
import type { ZipEntry } from './zip';

/** Each design's front and back, drawn once however many copies or sheets it is on. */
interface Drawn {
  front: Map<Design, HTMLCanvasElement>;
  back: Map<Design, HTMLCanvasElement>;
}

/** The pictures to draw for some sheets: both sides of each design, at its deck's largest cell. */
function picturesFor(sheets: readonly DeckSheet[]): { design: Design; picture: Picture }[] {
  const cellWidth = new Map<Deck, number>();
  for (const sheet of sheets) {
    cellWidth.set(sheet.deck, Math.max(cellWidth.get(sheet.deck) ?? 0, sheet.cell[0]));
  }
  return [...cellWidth].flatMap(([deck, width]) => {
    const pixelRatio = width / (sizeOf(deck.type)[0] * PX);
    return [...new Set(deck.cards)].flatMap((design) =>
      (['up', 'down'] as const).map((face) => ({
        design,
        picture: {
          label: `${design.id} ${face === 'up' ? 'front' : 'back'}`,
          spec: design.copies[0]!,
          type: deck.type,
          face,
          pixelRatio,
        },
      })),
    );
  });
}

function samePicture(a: HTMLCanvasElement, b: HTMLCanvasElement): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  const pixels = (canvas: HTMLCanvasElement) =>
    canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  const [first, second] = [pixels(a), pixels(b)];
  return first.every((value, i) => value === second[i]);
}

/** A grid of pictures, the last cell holding `hidden`. */
function gridPicture(
  sheet: DeckSheet,
  pictures: readonly HTMLCanvasElement[],
  hidden: HTMLCanvasElement,
): HTMLCanvasElement {
  const { columns, rows } = sheet.grid;
  const [width, height] = sheet.cell;
  const canvas = document.createElement('canvas');
  canvas.width = columns * width;
  canvas.height = rows * height;
  const context = canvas.getContext('2d')!;
  const place = (picture: HTMLCanvasElement, cell: number) =>
    context.drawImage(
      picture,
      (cell % columns) * width,
      Math.floor(cell / columns) * height,
      width,
      height,
    );
  pictures.forEach(place);
  place(hidden, columns * rows - 1);
  return canvas;
}

/** The archive: each sheet of fronts, the backs as one picture or a sheet, and the notes. */
async function sheetFiles(
  project: string,
  sheets: readonly DeckSheet[],
  drawn: Drawn,
): Promise<ZipEntry[]> {
  const backOf = (design: Design) => drawn.back.get(design)!;
  const shared = new Map<Deck, boolean>();
  for (const sheet of sheets) {
    const first = backOf(sheet.deck.cards[0]!);
    shared.set(
      sheet.deck,
      sheet.deck.cards.every((card) => samePicture(backOf(card), first)),
    );
  }
  const pictures = new Map<string, HTMLCanvasElement>();
  for (const sheet of sheets) {
    const hidden = backOf(sheet.cards[0]!);
    const fronts = sheet.cards.map((card) => drawn.front.get(card)!);
    pictures.set(`${sheet.name}.png`, gridPicture(sheet, fronts, hidden));
    const backs = shared.get(sheet.deck)
      ? hidden
      : gridPicture(sheet, sheet.cards.map(backOf), hidden);
    pictures.set(backFile(sheet, shared.get(sheet.deck)!), backs);
  }
  const files = await Promise.all(
    [...pictures].map(async ([name, canvas]) => ({ name, data: await pngOf(canvas) })),
  );
  const notes = loadingNotes(project, sheets, (deck) => shared.get(deck)!);
  return [...files, { name: 'Tabletop Simulator.txt', data: new TextEncoder().encode(notes) }];
}

/** Drawing both sides of each card on some sheets, and laying them out as the archive's files. */
export function sheetsRun(project: string, sheets: readonly DeckSheet[]): ExportRun {
  const pictures = picturesFor(sheets);
  return {
    pictures: pictures.map(({ picture }) => picture),
    bleed: 0,
    files: (canvases) => {
      const drawn: Drawn = { front: new Map(), back: new Map() };
      pictures.forEach(({ design, picture }, i) =>
        drawn[picture.face === 'up' ? 'front' : 'back'].set(design, canvases[i]!),
      );
      return sheetFiles(project, sheets, drawn);
    },
  };
}

/** The Export deck sheets button, and the dialog that draws, lays out and downloads the sheets. */
export function ExportSheets({
  project,
  decks,
  assets,
}: Readonly<{ project: string; decks: readonly Deck[]; assets: Assets }>) {
  const sheets = deckSheets(decks);
  const cards = decks.reduce((sum, deck) => sum + deck.cards.length, 0);
  const start = () => sheetsRun(project, sheets);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <ExportDialog
      label="Export deck sheets…"
      title="Export deck sheets"
      fileName={`${project}-deck-sheets.zip`}
      disabled={sheets.length === 0}
      assets={assets}
      start={start}
    >
      <p>
        {plural(cards, 'card', 'cards')} of the chosen components in{' '}
        {plural(decks.length, 'deck', 'decks')}, on {plural(sheets.length, 'sheet', 'sheets')} for
        Tabletop Simulator, with their backs and notes on loading them, in a ZIP file.
      </p>
      <p className="muted">
        Every copy is on the sheet, without bleed. Only cards are on sheets: components that stack
        and have two sides. Export images for the other components.
      </p>
    </ExportDialog>
  );
}
