import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import { itemsSummary, pageFor } from '../../src/design/pages';

const board: ComponentType = {
  id: 'board',
  is: 'piece',
  size: [100, 100],
  face: {
    layers: [{ shape: 'circle', at: [5, 5], size: [10, 10] }],
    labels: [
      { field: 'name', at: [0, 0] },
      { text: 'Score', at: [0, 10] },
    ],
  },
  flippable: { back: { labels: [{ text: 'Back', at: [0, 0] }] } },
  container: [{ id: 'market', area: { at: [0, 0], size: [50, 50] } }],
};

describe('pageFor', () => {
  it('opens the drop areas for a selected drop area', () => {
    expect(pageFor(board, { side: 'front', target: 0 })).toEqual({ kind: 'drop-areas' });
  });

  it('opens a side’s drawing for a layer or a label', () => {
    expect(pageFor(board, { side: 'front', layer: 1 })).toEqual({ kind: 'drawing', side: 'front' });
    expect(pageFor(board, { side: 'front', layer: 0 })).toEqual({ kind: 'drawing', side: 'front' });
    expect(pageFor(board, { side: 'back', layer: 0 })).toEqual({ kind: 'drawing', side: 'back' });
  });

  it('has no page for nothing selected, or a layer that is gone', () => {
    expect(pageFor(board, { side: 'front' })).toBeUndefined();
    expect(pageFor(board, { side: 'front', layer: 9 })).toBeUndefined();
  });
});

describe('itemsSummary', () => {
  it('names layers by what they draw, then labels by their field or text', () => {
    expect(itemsSummary(board, 'front')).toEqual(['shape circle', 'name', 'Score']);
    expect(itemsSummary(board, 'back')).toEqual(['Back']);
  });
});
