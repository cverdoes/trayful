// The parts of a grid that its rows and header draw, and that GridFrame
// coordinates: a cell, which shows when it is picked, and a column's edge,
// dragged to make the column wider or narrower.
import { createContext, useContext, useRef, type ReactNode } from 'react';
import type { Cell } from './grid';
import { inBounds, type Bounds } from './range';

/** What a grid tells its cells: the cells picked, and how to set a column's width. */
export interface GridState {
  /** The block of cells picked, when it is more than one. */
  picked?: Bounds;
  /** Sets a column's width in pixels, or undefined to fit it to its texts again. */
  resize: (col: number, width: number | undefined) => void;
}

export const GridContext = createContext<GridState>({ resize: () => undefined });

/** The narrowest a column can be dragged to, in pixels. */
const NARROWEST = 48;

/** The cell an element is in, if it is in one. */
export function cellOf(element: Element): Cell | undefined {
  const name = element.closest<HTMLElement>('[data-cell]')?.dataset.cell;
  if (name === undefined) return undefined;
  const [row = 0, col = 0] = name.split(':').map(Number);
  return { row, col };
}

/** A cell of the grid, which the keys find by its place: a `td`, or a `th` in the header row. */
export function GridCell({
  at,
  header = false,
  children,
}: Readonly<{ at: Cell; header?: boolean; children: ReactNode }>) {
  const { picked } = useContext(GridContext);
  const Tag = header ? 'th' : 'td';
  return (
    <Tag
      data-cell={`${at.row}:${at.col}`}
      className={picked && inBounds(picked, at) ? 'grid-picked' : undefined}
    >
      {children}
    </Tag>
  );
}

/** The right edge of a column's header: drag it to resize the column, double-click it to fit the column again. */
export function ColumnEdge({ col, name }: Readonly<{ col: number; name: string }>) {
  const { resize } = useContext(GridContext);
  const drag = useRef<{ x: number; width: number }>(undefined);
  return (
    <span
      className="grid-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize column ${name}`}
      title="Drag to resize, double-click to fit"
      onPointerDown={(e) => {
        // The drag is the edge's own, not the start of picking cells.
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const cell = e.currentTarget.parentElement!;
        drag.current = { x: e.clientX, width: cell.getBoundingClientRect().width };
      }}
      onPointerMove={(e) => {
        const from = drag.current;
        if (from) resize(col, Math.max(NARROWEST, Math.round(from.width + e.clientX - from.x)));
      }}
      onPointerUp={() => (drag.current = undefined)}
      onPointerCancel={() => (drag.current = undefined)}
      onDoubleClick={() => resize(col, undefined)}
    />
  );
}
