// A block of cells picked in a grid, and what copying it out or pasting into
// designs typed in rows makes of it.
import { copiedCells, type Cell } from './grid';
import { typedValue, withValue, type Column, type Values } from './tray';

/** Cells picked from `anchor`, where the picking started, to `focus`, where it is now. */
export interface Range {
  anchor: Cell;
  focus: Cell;
}

/** The rows and columns a range covers, ends included. */
export interface Bounds {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export function boundsOf({ anchor, focus }: Range): Bounds {
  return {
    top: Math.min(anchor.row, focus.row),
    left: Math.min(anchor.col, focus.col),
    bottom: Math.max(anchor.row, focus.row),
    right: Math.max(anchor.col, focus.col),
  };
}

export function inBounds(bounds: Bounds, at: Cell): boolean {
  return (
    at.row >= bounds.top &&
    at.row <= bounds.bottom &&
    at.col >= bounds.left &&
    at.col <= bounds.right
  );
}

export const sameCell = (a: Cell, b: Cell) => a.row === b.row && a.col === b.col;

/** A cell as a spreadsheet puts it on the clipboard: quoted, quotes doubled, when it holds a tab, a line break or a quote. */
function copiedCell(text: string): string {
  return /[\t\r\n"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The cells in `bounds` as text for the clipboard: a line per row and a tab between cells, as a spreadsheet copies them. */
export function copiedText(bounds: Bounds, text: (at: Cell) => string): string {
  const lines: string[] = [];
  for (let row = bounds.top; row <= bounds.bottom; row++) {
    const cells: string[] = [];
    for (let col = bounds.left; col <= bounds.right; col++)
      cells.push(copiedCell(text({ row, col })));
    lines.push(cells.join('\t'));
  }
  return lines.join('\n');
}

/**
 * Designs typed in rows with pasted cells written in from `at`, rightwards and down:
 * a column per field, then the row's copies. A cell becomes a value of its field's
 * kind, an empty one takes the value out, and rows are added for cells that run past
 * the last row; cells past the copies are left out. Undefined when the text is a
 * single cell, which the box takes as typed.
 */
export function pastedRows(
  rows: Values[],
  columns: Column[],
  at: Cell,
  text: string,
): Values[] | undefined {
  const cells = copiedCells(text);
  if (cells.length === 1 && cells[0]!.length === 1) return undefined;
  const names = [...columns.map((c) => c.name), 'count'];
  const next = [...rows];
  cells.forEach((pasted, i) => {
    let row = next[at.row + i] ?? {};
    pasted.forEach((cell, j) => {
      const name = names[at.col + j];
      if (name === undefined) return;
      const field = columns.find((c) => c.name === name)?.field;
      row = withValue(row, name, cell === '' ? undefined : typedValue(name, cell, field)) ?? {};
    });
    next[at.row + i] = row;
  });
  return next;
}
