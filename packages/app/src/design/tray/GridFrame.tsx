// The frame the Tray's grids share: a ruled table that looks and moves like a
// spreadsheet, whatever is in its cells. A cell is a GridCell, holding a box to
// type in, a drop-down or a picker. Blocks of cells are picked as in
// usePicking.ts, and columns are resized by their header's edge.
import type { ClipboardEvent, KeyboardEvent, ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { cellAfterKey, type Cell, type CellKey, type GridSize } from './grid';
import { cellOf, GridContext } from './GridCell';
import { useColumnSizes } from './useColumnSizes';
import { usePicking } from './usePicking';

/** What a cell can hold that takes the focus. */
const FOCUSABLE = 'input, select, summary, .ui-colour-button';

/** What the keys move the focus from: a box to type in or tick, or a colour's button. */
const MOVES_FROM = "input:not([type='color']), .ui-colour-button";

/** Keys that leave a picked block as it is: the ones held for Shift-picking or a copy. */
const KEEPS_PICKED = new Set(['Shift', 'Control', 'Meta', 'Alt']);

/**
 * A grid of cells: the arrow keys and Enter move between its text boxes and
 * tick boxes, as in a spreadsheet, and Shift with an arrow picks a block of cells
 * to copy. A drop-down keeps its keys, which pick from it, and a colour's button
 * keeps Enter, which opens its picker.
 */
export function GridFrame({
  widths,
  size,
  trailing = false,
  onPaste,
  cellText,
  onFocusRow,
  children,
}: Readonly<{
  /** How wide each column is, in characters. */
  widths: number[];
  size: GridSize;
  /** Whether a narrow column follows the last, for a button to add a column. */
  trailing?: boolean;
  /** Takes text pasted into a cell; true when the grid used it, so the cell's box should not. */
  onPaste?: (at: Cell, text: string) => boolean;
  /** A cell's text, as a block of cells picked is copied out. */
  cellText: (at: Cell) => string;
  /** Says which row a cell was entered in, such as for a picture of that design. */
  onFocusRow?: (row: number) => void;
  /** The table's head, body and foot. */
  children: ReactNode;
}>) {
  const picking = usePicking();
  const sized = useColumnSizes(widths.length);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const box = e.target;
    if (!(box instanceof HTMLElement) || !box.matches(MOVES_FROM)) return;
    if (box instanceof HTMLButtonElement && e.key === 'Enter') return;
    const at = cellOf(box);
    if (!at || e.nativeEvent.isComposing) return;
    const pressed = keyIn(e, box);
    const picks = pressed.shift && e.key.startsWith('Arrow');
    if (!picks && !KEEPS_PICKED.has(e.key) && !e.ctrlKey && !e.metaKey) picking.clear();
    const next = cellAfterKey(pressed, picks ? (picking.range?.focus ?? at) : at, size);
    if (!next) return;
    e.preventDefault();
    if (picks) picking.pick({ anchor: picking.range?.anchor ?? at, focus: next });
    else focusCell(e.currentTarget, next);
  };
  const paste = (e: ClipboardEvent<HTMLDivElement>) => {
    const at = e.target instanceof Element ? cellOf(e.target) : undefined;
    if (!at || !onPaste?.(picking.pasteAt(at), e.clipboardData.getData('text/plain'))) return;
    e.preventDefault();
    picking.clear();
  };
  return (
    <GridContext.Provider value={{ picked: picking.bounds, resize: sized.resize }}>
      {/* The keys are handled here for every cell at once; the cells' own boxes take the focus. */}
      <div
        className="tray-grid"
        onKeyDown={onKeyDown}
        onPaste={paste}
        onCopy={(e) => picking.copy(e, cellText)}
        {...picking.pointer}
        onFocus={(e) => {
          const at = cellOf(e.target);
          if (at) onFocusRow?.(at.row);
        }}
      >
        <table ref={sized.table} className={sized.widths.some(Boolean) ? 'grid-sized' : undefined}>
          <colgroup>
            <col className="grid-gutter" />
            {widths.map((width, j) => (
              <col
                key={j}
                style={{ width: sized.widths[j] ? `${sized.widths[j]}px` : `${width}ch` }}
              />
            ))}
            {trailing && <col className="grid-gutter" />}
          </colgroup>
          {children}
        </table>
      </div>
    </GridContext.Provider>
  );
}

/** A key pressed in a cell's box, with where its caret is. A tick box or a button has no text to move in. */
function keyIn(e: KeyboardEvent, box: HTMLElement): CellKey {
  if (!(box instanceof HTMLInputElement) || box.type !== 'text')
    return { key: e.key, shift: e.shiftKey, atStart: true, atEnd: true };
  const { selectionStart, selectionEnd, value } = box;
  const whole = selectionStart === 0 && selectionEnd === value.length;
  return {
    key: e.key,
    shift: e.shiftKey,
    atStart: whole || selectionEnd === 0,
    atEnd: whole || selectionStart === value.length,
  };
}

/** Moves the focus to a cell. Its text is selected, so typing replaces it, as in a spreadsheet. */
function focusCell(grid: HTMLElement, at: Cell): void {
  const cell = grid.querySelector(`[data-cell="${at.row}:${at.col}"]`);
  const box = cell?.querySelector<HTMLElement>(FOCUSABLE);
  box?.focus();
  if (box instanceof HTMLInputElement && box.type === 'text') box.select();
}

/** The start of a row: its number, which its remove button takes the place of on hover. */
export function RowHead({
  index,
  onRemove,
  only = false,
}: Readonly<{
  index: number;
  onRemove: () => void;
  /** Whether this is the only row, which stays. */
  only?: boolean;
}>) {
  return (
    <th scope="row" className="grid-row-head">
      <span>{index + 1}</span>
      <button
        type="button"
        className="grid-remove"
        aria-label={`Remove row ${index + 1}`}
        title="Remove row"
        disabled={only}
        onClick={onRemove}
      >
        <Icon name="x" />
      </button>
    </th>
  );
}

/** The foot of a grid: a button across it that adds a row. */
export function AddRow({ span, onAdd }: Readonly<{ span: number; onAdd: () => void }>) {
  return (
    <tfoot>
      <tr>
        <td colSpan={span}>
          <button type="button" className="grid-add-row" aria-label="Add row" onClick={onAdd}>
            <Icon name="plus" /> Row
          </button>
        </td>
      </tr>
    </tfoot>
  );
}
