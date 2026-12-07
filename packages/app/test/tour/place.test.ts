import { describe, expect, it } from 'vitest';
import { GAP, placeCard, ringAround } from '../../src/tour/place';

const view = { width: 1280, height: 800 };
const card = { width: 360, height: 200 };

describe('placeCard', () => {
  it('puts a step about the whole page in the middle', () => {
    expect(placeCard(undefined, card, view)).toEqual({ kind: 'centre', x: 460, y: 300 });
  });

  it('puts the card below a button in the top bar, centred on it', () => {
    const button = { x: 600, y: 10, width: 32, height: 32 };
    expect(placeCard(button, card, view)).toEqual({
      kind: 'beside',
      side: 'below',
      x: 436,
      y: 42 + GAP,
    });
  });

  it('puts it above something along the bottom', () => {
    const hand = { x: 0, y: 650, width: 1280, height: 150 };
    expect(placeCard(hand, card, view)).toMatchObject({ side: 'above', y: 650 - GAP - 200 });
  });

  it('keeps it inside the window near an edge', () => {
    const corner = { x: 1250, y: 10, width: 24, height: 24 };
    expect(placeCard(corner, card, view)).toMatchObject({ x: 1280 - 360 - GAP });
  });

  it('puts it beside something as tall as the window', () => {
    const side = { x: 0, y: 0, width: 300, height: 800 };
    expect(placeCard(side, card, view)).toMatchObject({ side: 'right', x: 300 + GAP });
  });

  it('puts it in the middle of something that fills the window', () => {
    const table = { x: 0, y: 0, width: 1280, height: 800 };
    expect(placeCard(table, card, view).kind).toBe('centre');
  });

  it('makes it a sheet along the bottom of a narrow window', () => {
    const button = { x: 10, y: 10, width: 32, height: 32 };
    expect(placeCard(button, card, { width: 400, height: 800 })).toEqual({ kind: 'sheet' });
  });
});

describe('ringAround', () => {
  it('reaches a little past what it rings', () => {
    expect(ringAround({ x: 10, y: 20, width: 30, height: 40 })).toEqual({
      x: 6,
      y: 16,
      width: 38,
      height: 48,
    });
  });
});
