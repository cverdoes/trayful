import type { TableState } from '@trayful/core';
import Konva from 'konva';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenForTouch, LONG_PRESS_MS, type TouchCanvas } from '../../src/table/touch';
import { useStore } from '../../src/store';
import { exampleTable } from '../helpers';

type Listener = (e: TouchEvent) => void;

/** A tile's canvas with a card drawn on it, which a test touches with fingers. */
class FakeCanvas implements TouchCanvas {
  readonly listeners = new Map<string, Listener>();
  dragging = false;
  stopped = 0;
  constructor(readonly under: Konva.Node | null) {}
  container() {
    const { listeners } = this;
    return {
      addEventListener(type: string, listener: Listener) {
        listeners.set(type, listener);
      },
      removeEventListener(type: string) {
        listeners.delete(type);
      },
      getBoundingClientRect: () => ({ left: 10, top: 20 }),
    };
  }
  isDragging() {
    return this.dragging;
  }
  stopDrag() {
    this.dragging = false;
    this.stopped++;
  }
  getIntersection() {
    return this.under;
  }
  /** Fingers at page points; returns whether the event was kept from going further. */
  touch(type: string, points: [number, number][]) {
    const event = {
      touches: points.map(([clientX, clientY]) => ({ clientX, clientY })),
      stopped: false,
      prevented: false,
      stopPropagation() {
        this.stopped = true;
      },
      preventDefault() {
        this.prevented = true;
      },
    };
    this.listeners.get(type)?.(event as unknown as TouchEvent);
    return event.stopped;
  }
}

const CARD = 'action-card.raid.1';
let table: TableState;
const initial = useStore.getState();

beforeAll(async () => {
  ({ table } = await exampleTable());
});

beforeEach(() => {
  vi.useFakeTimers();
  useStore.setState(
    {
      ...initial,
      table: { ...table, hands: {}, bags: {} },
      viewports: { centre: { x: 0, y: 0, scale: 1 } },
    },
    true,
  );
});
afterEach(() => vi.useRealTimers());

function scene() {
  const card = new Konva.Group();
  const face = new Konva.Rect();
  card.add(face);
  const nodes = new Map([[CARD, card]]);
  const canvas = new FakeCanvas(face);
  const stop = listenForTouch('centre', nodes, canvas);
  return { canvas, nodes, card, stop };
}

const centre = () => useStore.getState().viewports.centre!;

describe('touch on a tile', () => {
  it('zooms and pans with two fingers, keeping the drag from starting', () => {
    const { canvas } = scene();
    canvas.dragging = true;
    canvas.touch('touchstart', [
      [110, 120],
      [210, 120],
    ]);
    expect(canvas.stopped).toBe(1);
    const kept = canvas.touch('touchmove', [
      [60, 140],
      [260, 140],
    ]);
    expect(kept).toBe(true);
    // The middle stays over the same table point, now twice as large and 20 px lower.
    expect(centre()).toEqual({ scale: 2, x: -150, y: -80 });
    canvas.touch('touchend', [[60, 140]]);
    expect(
      canvas.touch('touchmove', [
        [70, 150],
        [10, 10],
      ]),
    ).toBe(false);
  });

  it('shows a piece large when a finger rests on it, and not when it moves away', () => {
    const { canvas } = scene();
    canvas.touch('touchstart', [[100, 100]]);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(useStore.getState().magnifier).toMatchObject({ piece: CARD, sticky: true });

    useStore.setState({ magnifier: undefined });
    canvas.touch('touchstart', [[100, 100]]);
    canvas.touch('touchmove', [[130, 100]]);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(useStore.getState().magnifier).toBeUndefined();
  });

  it('points at the spot when a finger rests on empty table', () => {
    const card = new Konva.Group();
    const canvas = new FakeCanvas(null);
    listenForTouch('centre', new Map([[CARD, card]]), canvas);
    const sent: unknown[] = [];
    const player = { id: 'p1', name: 'Ann', color: 'red', kind: 'person', role: 'host' } as const;
    useStore.setState({
      me: { player, host: true, invited: false, joined: true },
      send: (message) => {
        sent.push(message);
      },
    });
    canvas.touch('touchstart', [[110, 220]]);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(sent).toEqual([{ type: 'point', at: [100, 200], surface: 'centre' }]);
    expect(useStore.getState().magnifier).toBeUndefined();
  });

  it('stops listening when the tile goes', () => {
    const { canvas, stop } = scene();
    canvas.touch('touchstart', [[100, 100]]);
    stop();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(useStore.getState().magnifier).toBeUndefined();
    expect(canvas.listeners.size).toBe(0);
  });
});
