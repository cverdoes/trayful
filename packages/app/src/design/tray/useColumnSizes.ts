// The widths a grid's columns are dragged to. Once one column is dragged, every
// column keeps the width it had, so the others do not give or take the
// difference, and the grid scrolls sideways when it grows past its card.
import { useRef, useState } from 'react';

interface Sizes {
  /** How many columns the widths are for. */
  count: number;
  /** Each column's width in pixels, by its place; undefined to fit its texts. */
  widths: (number | undefined)[];
}

export function useColumnSizes(count: number) {
  const table = useRef<HTMLTableElement>(null);
  const [sized, setSized] = useState<Sizes>({ count, widths: [] });
  // A column added or removed moves the places, so the widths are forgotten.
  const widths = sized.count === count ? sized.widths : [];
  const resize = (col: number, width: number | undefined) =>
    setSized((last) => {
      const kept = last.count === count ? last.widths : [];
      const next = kept.some(Boolean) ? [...kept] : drawnWidths(table.current, count);
      next[col] = width;
      return { count, widths: next };
    });
  return { table, widths, resize };
}

/** The widths the columns are drawn at now, in pixels, leaving out the row numbers' column. */
function drawnWidths(table: HTMLTableElement | null, count: number): number[] {
  const cols = [...(table?.querySelectorAll(':scope > colgroup > col') ?? [])].slice(1, count + 1);
  return cols.map((col) => Math.round(col.getBoundingClientRect().width));
}
