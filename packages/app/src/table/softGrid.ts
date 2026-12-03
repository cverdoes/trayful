// The soft grid: while it is on, pieces dropped at a free spot on the table land on the
// nearest point of a 10 mm grid, so rows line up without measuring. Snap spots on
// boards still win. Each browser remembers whether it is on.

/** The grid's step, in millimetres. */
export const GRID_MM = 10;

const KEY = 'trayful.softGrid';

/** The nearest point of the grid. */
export function onGrid([x, y]: readonly [number, number]): [number, number] {
  return [Math.round(x / GRID_MM) * GRID_MM, Math.round(y / GRID_MM) * GRID_MM];
}

/** Whether this browser has the grid on. */
export function loadSoftGrid(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    // Storage can be switched off, and is missing outside a browser; off is fine then.
    return false;
  }
}

/** Remembers whether the grid is on in this browser. */
export function saveSoftGrid(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered, then; it still works until the page is closed.
  }
}
