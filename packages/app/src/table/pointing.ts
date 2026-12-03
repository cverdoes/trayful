// Pointing at a spot for everyone at the table: Alt+click, or P at the pointer. A point
// is not a change to the table; it shows as a ripple in the player's colour for a moment.
import { useStore } from '../store';

/** Where the pointer is over the table, for P to point at. */
let pointer: { surface: string; at: [number, number] } | undefined;

/** Follows the pointer over a surface's canvas, or off the table. */
export function followPointer(surface: string, at: [number, number] | undefined): void {
  pointer = at ? { surface, at } : undefined;
}

/** Points at a spot, for someone who joined the table. Returns whether it did. */
export function pointAt(surface: string, at: readonly [number, number]): boolean {
  const { me, send } = useStore.getState();
  if (!me?.player) return false;
  send({ type: 'point', at: [at[0], at[1]], surface });
  return true;
}

/** Points at the spot under the pointer, for P. Returns whether there was one. */
export function pointHere(): boolean {
  return pointer !== undefined && pointAt(pointer.surface, pointer.at);
}
