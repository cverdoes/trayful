// Picking a block of cells in a grid, as in a spreadsheet: Shift with the arrow
// keys or a click, or a drag from one cell to another. The block is copied out
// as a spreadsheet copies one, and a paste starts at its top left cell.
import { useRef, useState, type ClipboardEvent, type FocusEvent, type PointerEvent } from 'react';
import type { Cell } from './grid';
import { cellOf } from './GridCell';
import { boundsOf, copiedText, inBounds, sameCell, type Bounds, type Range } from './range';

export interface Picking {
  /** The block picked, when it is more than one cell. */
  range?: Range;
  bounds?: Bounds;
  pick: (range: Range) => void;
  clear: () => void;
  /** Where a paste into `at` starts: the top left of the block picked, if `at` is in it. */
  pasteAt: (at: Cell) => Cell;
  /** Puts the block on the clipboard; false when none is picked, so a box copies its own text. */
  copy: (e: ClipboardEvent, text: (at: Cell) => string) => boolean;
  /** For the grid's element: a click with Shift, or a drag across cells, picks them. */
  pointer: {
    onPointerDown: (e: PointerEvent) => void;
    onPointerOver: (e: PointerEvent) => void;
    onPointerUp: () => void;
    onBlur: (e: FocusEvent) => void;
  };
}

export function usePicking(): Picking {
  const [range, setRange] = useState<Range>();
  // The cell a drag started in, while the button is down.
  const dragFrom = useRef<Cell>(undefined);
  const pick = (next: Range) => setRange(sameCell(next.anchor, next.focus) ? undefined : next);
  const clear = () => setRange(undefined);
  const bounds = range && boundsOf(range);
  return {
    range,
    bounds,
    pick,
    clear,
    pasteAt: (at) => (bounds && inBounds(bounds, at) ? { row: bounds.top, col: bounds.left } : at),
    copy: (e, text) => {
      if (!bounds) return false;
      e.clipboardData.setData('text/plain', copiedText(bounds, text));
      e.preventDefault();
      return true;
    },
    pointer: {
      onPointerDown: (e) => {
        const at = e.target instanceof Element ? cellOf(e.target) : undefined;
        if (!at) return;
        const focused = document.activeElement;
        const from = focused && e.currentTarget.contains(focused) ? cellOf(focused) : undefined;
        if (e.shiftKey && from) {
          // The focus stays in the cell the block started from.
          e.preventDefault();
          pick({ anchor: range?.anchor ?? from, focus: at });
          return;
        }
        clear();
        dragFrom.current = at;
      },
      onPointerOver: (e) => {
        const at = e.target instanceof Element ? cellOf(e.target) : undefined;
        if (at && dragFrom.current && e.buttons === 1)
          pick({ anchor: dragFrom.current, focus: at });
      },
      onPointerUp: () => (dragFrom.current = undefined),
      onBlur: (e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
          clear();
      },
    },
  };
}
