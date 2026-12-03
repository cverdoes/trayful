// The spots players point at, as the table shows them: each for a moment, then gone.
import { CENTRE, type ServerMessage } from '@trayful/core';

/** A spot someone pointed at, on a surface, in millimetres. */
export interface Point {
  /** Tells points apart, also two at the same spot. */
  key: number;
  player: string;
  surface: string;
  at: [number, number];
  /** When it arrived, in milliseconds. */
  time: number;
}

/** How long a point shows. */
export const POINT_MS = 1600;

let count = 0;

/** The points to show once `message` arrived at `now`: the new one, and those still showing. */
export function pointsAfter(
  points: readonly Point[],
  { player, at, surface }: Extract<ServerMessage, { type: 'pointed' }>,
  now: number,
): Point[] {
  count += 1;
  const point = { key: count, player, surface: surface ?? CENTRE, at, time: now };
  return [...stillShowing(points, now), point];
}

/** The points that have not faded yet. */
export function stillShowing(points: readonly Point[], now: number): Point[] {
  return points.filter((p) => now - p.time < POINT_MS);
}
