// Touch on a tablet: two fingers pinch to zoom and slide to pan the table, and a
// finger held still shows a piece large, as Space does under a mouse, or points at
// the spot for everyone, as Alt+click does. One finger dragging, a tap and a double
// tap are the canvas's own mouse events.
import type Konva from 'konva';
import { useEffect, type RefObject } from 'react';
import { hoverShape } from './hover';
import { openMagnifier } from './magnify';
import { pointAt } from './pointing';
import { pinchTo, toWorld, viewportOf } from './viewport';
import { useStore } from '../store';

interface Point {
  x: number;
  y: number;
}

/** Holding a finger still this long shows a piece large, or points at the spot. */
export const LONG_PRESS_MS = 500;
/** A finger that moves further than this, in pixels, is dragging, not holding still. */
const STILL = 10;

/** Where two fingers are now, and how far apart: the middle between them and the distance. */
export function between([a, b]: readonly [Point, Point]): { middle: Point; apart: number } {
  return {
    middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    apart: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

/**
 * The zoom and pan for two fingers moving from `before` to `after`: the table point
 * under their middle stays under it, scaled by how much further apart they are.
 */
export function pinchStep(
  before: readonly [Point, Point],
  after: readonly [Point, Point],
): { from: Point; to: Point; factor: number } {
  const was = between(before);
  const now = between(after);
  const factor = was.apart > 0 && now.apart > 0 ? now.apart / was.apart : 1;
  return { from: was.middle, to: now.middle, factor };
}

type TouchType = 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel';

/** What touch handling needs of a tile's canvas; a Konva stage has it all. */
export interface TouchCanvas {
  container(): {
    addEventListener(
      type: TouchType,
      listener: (e: TouchEvent) => void,
      options?: AddEventListenerOptions,
    ): void;
    removeEventListener(type: TouchType, listener: (e: TouchEvent) => void): void;
    getBoundingClientRect(): { left: number; top: number };
  };
  isDragging(): boolean;
  stopDrag(): void;
  getIntersection(at: Point): Konva.Node | null;
}

/** The fingers on a canvas, in its own coordinates. */
function fingers(evt: TouchEvent, canvas: TouchCanvas): Point[] {
  const box = canvas.container().getBoundingClientRect();
  return Array.from(evt.touches, (t) => ({ x: t.clientX - box.left, y: t.clientY - box.top }));
}

/** Two fingers, or nothing when there are more or fewer. */
function pair(points: Point[]): [Point, Point] | undefined {
  return points.length === 2 ? [points[0]!, points[1]!] : undefined;
}

/**
 * Touch on one tile's canvas: two fingers zoom and pan it, and a long press shows
 * a piece large, or points at the table or a board in place. It listens to the page's own touch events, beside the canvas
 * library's: that one stops reporting moves once a finger drags, and a pinch must
 * keep it from starting a drag at all.
 */
export function useTouch(
  surface: string,
  nodes: ReadonlyMap<string, Konva.Group>,
  stage: RefObject<Konva.Stage | null>,
) {
  useEffect(() => {
    const canvas = stage.current;
    return canvas ? listenForTouch(surface, nodes, canvas) : undefined;
  }, [surface, nodes, stage]);
}

/** Starts handling touch on a tile's canvas, as `useTouch` does; returns how to stop. */
export function listenForTouch(
  surface: string,
  nodes: ReadonlyMap<string, Konva.Group>,
  canvas: TouchCanvas,
): () => void {
  const container = canvas.container();
  let pinch: [Point, Point] | undefined;
  let press: { at: Point; timer: ReturnType<typeof setTimeout> } | undefined;
  const endPress = () => {
    if (press) clearTimeout(press.timer);
    press = undefined;
  };
  const startPress = (at: Point) => {
    endPress();
    const timer = setTimeout(() => {
      press = undefined;
      if (canvas.isDragging()) return;
      hoverShape(nodes, canvas.getIntersection(at) ?? undefined);
      const { hovered, hoveredPiece } = useStore.getState();
      // A piece that can be moved shows large; the table or a board in place is pointed at.
      if (hovered && hoveredPiece) openMagnifier(hoveredPiece);
      else pointAt(surface, toWorld(viewportOf(useStore.getState(), surface), at));
    }, LONG_PRESS_MS);
    press = { at, timer };
  };

  const onStart = (e: TouchEvent) => {
    const points = fingers(e, canvas);
    pinch = pair(points);
    if (pinch) {
      endPress();
      // The first finger may have started moving the table or a piece; the second takes over.
      if (canvas.isDragging()) canvas.stopDrag();
      for (const node of nodes.values()) if (node.isDragging()) node.stopDrag();
    } else if (points.length === 1) startPress(points[0]!);
    else endPress();
  };
  const onMove = (e: TouchEvent) => {
    const points = fingers(e, canvas);
    if (
      press &&
      points[0] &&
      Math.hypot(points[0].x - press.at.x, points[0].y - press.at.y) > STILL
    )
      endPress();
    const two = pair(points);
    if (!two || !pinch) return;
    // Keeps the canvas library, which listens on the window, from starting a drag.
    e.stopPropagation();
    e.preventDefault();
    const step = pinchStep(pinch, two);
    pinchTo(surface, step.from, step.to, step.factor);
    pinch = two;
  };
  const onEnd = (e: TouchEvent) => {
    endPress();
    pinch = pair(fingers(e, canvas));
  };

  container.addEventListener('touchstart', onStart);
  container.addEventListener('touchmove', onMove, { passive: false });
  container.addEventListener('touchend', onEnd);
  container.addEventListener('touchcancel', onEnd);
  return () => {
    endPress();
    container.removeEventListener('touchstart', onStart);
    container.removeEventListener('touchmove', onMove);
    container.removeEventListener('touchend', onEnd);
    container.removeEventListener('touchcancel', onEnd);
  };
}
