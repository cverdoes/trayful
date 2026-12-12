import { describe, expect, it, vi } from 'vitest';
import { rightDrag, type PointerWindow } from '../../src/table/rightDrag';

/** A window whose mouse events the test sends by hand. */
function fakeWindow() {
  const listeners = new Map<string, Set<(e: MouseEvent) => void>>();
  const win: PointerWindow = {
    addEventListener: (type, listener) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type, listener) => listeners.get(type)?.delete(listener),
  };
  const send = (type: 'mousemove' | 'mouseup', clientX: number, clientY: number, buttons = 2) => {
    for (const listener of [...(listeners.get(type) ?? [])])
      listener({ clientX, clientY, buttons } as MouseEvent);
  };
  const listening = () => [...listeners.values()].reduce((n, set) => n + set.size, 0);
  return { win, send, listening };
}

const press = (button: number) => ({ button, clientX: 100, clientY: 100 });

/** A pile's node at (10, 20) on the canvas. */
function pile() {
  let at = { x: 10, y: 20 };
  return {
    startDrag: vi.fn(),
    absolutePosition(to?: { x: number; y: number }) {
      if (to) at = to;
      return at;
    },
  };
}

describe('rightDrag', () => {
  it('starts dragging once the right button moves past a few pixels', () => {
    const { win, send, listening } = fakeWindow();
    const node = pile();
    rightDrag(press(2), node, win);
    send('mousemove', 101, 101);
    expect(node.startDrag).not.toHaveBeenCalled();
    send('mousemove', 100, 106);
    expect(node.startDrag).toHaveBeenCalledOnce();
    // It caught up with the pointer, so the drag holds it by the spot first pressed.
    expect(node.absolutePosition()).toEqual({ x: 10, y: 26 });
    send('mousemove', 120, 120);
    expect(node.startDrag).toHaveBeenCalledOnce();
    expect(listening()).toBe(0);
  });

  it('leaves a right click that does not move a click', () => {
    const { win, send, listening } = fakeWindow();
    const node = pile();
    rightDrag(press(2), node, win);
    send('mouseup', 101, 100);
    send('mousemove', 140, 100);
    expect(node.startDrag).not.toHaveBeenCalled();
    expect(listening()).toBe(0);
  });

  it('stops when the button was let go where the page did not see it', () => {
    const { win, send, listening } = fakeWindow();
    const node = pile();
    rightDrag(press(2), node, win);
    send('mousemove', 140, 100, 0);
    expect(node.startDrag).not.toHaveBeenCalled();
    expect(listening()).toBe(0);
  });

  it('leaves the other buttons to the canvas', () => {
    const { win, send, listening } = fakeWindow();
    const node = pile();
    rightDrag(press(0), node, win);
    rightDrag(press(1), node, win);
    send('mousemove', 140, 100);
    expect(node.startDrag).not.toHaveBeenCalled();
    expect(listening()).toBe(0);
  });
});
