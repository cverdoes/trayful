// Dragging with the right mouse button moves a whole pile, as Shift and the left
// button do. Konva drags only with the buttons in its global `dragButtons`, which
// leaves out the right one, and adding it there would let a right drag move single
// pieces and pan the table too. So a pile starts its own drag once the pointer
// has moved far enough with the right button held.

/** A right button that moves less than this, in pixels, is a click, not a drag. */
const STILL = 3;

/** The right mouse button in a mouse event's `button`. */
const RIGHT = 2;
/** The right mouse button in a mouse event's `buttons`, the ones held down. */
const RIGHT_HELD = 2;

/** What a right drag needs of the pile's canvas node. */
export interface Draggable {
  absolutePosition(): { x: number; y: number };
  absolutePosition(to: { x: number; y: number }): unknown;
  startDrag(): void;
}

/** Where a right drag listens for the pointer moving and the button let go. */
export interface PointerWindow {
  addEventListener(type: 'mousemove' | 'mouseup', listener: (e: MouseEvent) => void): void;
  removeEventListener(type: 'mousemove' | 'mouseup', listener: (e: MouseEvent) => void): void;
}

/**
 * Starts dragging `node` once the right button pressed in `down` moves past a few
 * pixels, held by the spot it was pressed on; letting go before that leaves it a
 * plain right click. Other buttons are left to Konva's own dragging.
 */
export function rightDrag(
  down: Pick<MouseEvent, 'button' | 'clientX' | 'clientY'>,
  node: Draggable,
  win: PointerWindow = window,
): void {
  if (down.button !== RIGHT) return;
  const stop = () => {
    win.removeEventListener('mousemove', move);
    win.removeEventListener('mouseup', stop);
  };
  const move = (e: MouseEvent) => {
    // Let go where the page did not see it, such as outside the window.
    if (!(e.buttons & RIGHT_HELD)) return stop();
    const dx = e.clientX - down.clientX;
    const dy = e.clientY - down.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < STILL) return;
    stop();
    // Catch up with the pointer first, so the pile keeps the spot it was grabbed by.
    const at = node.absolutePosition();
    node.absolutePosition({ x: at.x + dx, y: at.y + dy });
    node.startDrag();
  };
  win.addEventListener('mousemove', move);
  win.addEventListener('mouseup', stop);
}
