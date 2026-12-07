// Where a tour's card goes: beside the part of the page it is about, on the side with
// the most room, and always inside the window. On a narrow window it is a sheet along
// the bottom instead, so it never covers what it points at with a squeezed box.

/** A box on the page, in CSS pixels, as `getBoundingClientRect` gives it. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How big something is, in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/** Where the card goes: at a point, or as a sheet along the bottom of a narrow window. */
export type Placement =
  | { kind: 'beside'; x: number; y: number; side: 'below' | 'above' | 'right' | 'left' }
  | { kind: 'centre'; x: number; y: number }
  | { kind: 'sheet' };

/** At this width or less the card is a sheet along the bottom. */
export const NARROW = 640;

/** The room kept between the card and what it points at, and between it and the window's edge. */
export const GAP = 12;

/** How far the highlight reaches past what it points at. */
const RING = 4;

/** Where the card goes, for a step about `target` (or none, for a step about the whole page). */
export function placeCard(target: Box | undefined, card: Size, view: Size): Placement {
  if (view.width <= NARROW) return { kind: 'sheet' };
  if (!target) return centre(card, view);
  const room = {
    below: view.height - (target.y + target.height) - GAP,
    above: target.y - GAP,
    right: view.width - (target.x + target.width) - GAP,
    left: target.x - GAP,
  };
  const fits = {
    below: room.below >= card.height + GAP,
    above: room.above >= card.height + GAP,
    right: room.right >= card.width + GAP,
    left: room.left >= card.width + GAP,
  };
  const side = (['below', 'above', 'right', 'left'] as const).find((s) => fits[s]);
  // Nothing fits beside something that fills the window, such as the table: then the middle.
  if (!side) return centre(card, view);
  const centredX = target.x + target.width / 2 - card.width / 2;
  const centredY = target.y + target.height / 2 - card.height / 2;
  const spots: Record<typeof side, [number, number]> = {
    below: [centredX, target.y + target.height + GAP],
    above: [centredX, target.y - GAP - card.height],
    right: [target.x + target.width + GAP, centredY],
    left: [target.x - GAP - card.width, centredY],
  };
  const [x, y] = spots[side];
  return {
    kind: 'beside',
    side,
    x: clamp(x, GAP, view.width - card.width - GAP),
    y: clamp(y, GAP, view.height - card.height - GAP),
  };
}

/** The highlight around what a step is about: a little bigger, so its edge is not covered. */
export function ringAround(target: Box): Box {
  return {
    x: target.x - RING,
    y: target.y - RING,
    width: target.width + 2 * RING,
    height: target.height + 2 * RING,
  };
}

function centre(card: Size, view: Size): Placement {
  return {
    kind: 'centre',
    x: Math.max(GAP, (view.width - card.width) / 2),
    y: Math.max(GAP, (view.height - card.height) / 2),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
