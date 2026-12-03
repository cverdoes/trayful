import { describe, expect, it } from 'vitest';
import { between, pinchStep } from '../../src/table/touch.js';
import { clickOf } from '../../src/table/TableObjects.js';

describe('two fingers on the table', () => {
  it('meet in the middle between them', () => {
    expect(
      between([
        { x: 0, y: 0 },
        { x: 30, y: 40 },
      ]),
    ).toEqual({ middle: { x: 15, y: 20 }, apart: 50 });
  });

  it('zoom by how much further apart they move, around their middle', () => {
    const step = pinchStep(
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 50, y: 100 },
        { x: 250, y: 100 },
      ],
    );
    expect(step).toEqual({ from: { x: 150, y: 100 }, to: { x: 150, y: 100 }, factor: 2 });
  });

  it('pan by how far their middle slides, without zooming', () => {
    const step = pinchStep(
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 120, y: 140 },
        { x: 220, y: 140 },
      ],
    );
    expect(step).toEqual({ from: { x: 150, y: 100 }, to: { x: 170, y: 140 }, factor: 1 });
  });

  it('do not zoom when they start on the same spot', () => {
    const same = { x: 10, y: 10 };
    expect(pinchStep([same, same], [same, { x: 20, y: 10 }]).factor).toBe(1);
  });
});

describe('a click or a tap on a piece', () => {
  const keys = { altKey: false, shiftKey: true, metaKey: false, ctrlKey: false };

  it('takes its keys and place from a mouse', () => {
    const evt = { ...keys, clientX: 5, clientY: 6 } as MouseEvent;
    expect(clickOf(evt)).toEqual({ ...keys, clientX: 5, clientY: 6 });
  });

  it('takes its place from where the finger lifted', () => {
    const evt = { ...keys, changedTouches: [{ clientX: 7, clientY: 8 }] };
    expect(clickOf(evt as unknown as TouchEvent)).toEqual({ ...keys, clientX: 7, clientY: 8 });
  });
});
