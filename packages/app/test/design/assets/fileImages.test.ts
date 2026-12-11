import type { ComponentType, Scalar } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import { fileImages } from '../../../src/design/assets/fileImages';

const card = {
  id: 'card',
  name: 'Action card',
  size: [63, 88],
  is: 'piece',
  fields: { art: 'image?' },
  flippable: { back: { image: 'back' } },
  face: {
    layers: [{ image: 'frame.svg' }, { image: '{{art}}', when: '{{art}}' }, { image: 'named-art' }],
  },
} as unknown as ComponentType;

const board = {
  id: 'board',
  size: [200, 200],
  is: 'piece',
  face: { layers: [{ image: 'assets/board-art.svg' }, { image: '{{art}}' }] },
} as unknown as ComponentType;

const assets = {
  images: {
    back: { file: 'assets/back.svg', rows: 1, cols: 1 },
    'named-art': { file: 'assets/named.svg', rows: 1, cols: 1 },
  },
  colors: {},
};

describe('images used by file', () => {
  it('lists layer paths and the paths fields fill in, not named images', () => {
    const components: { type: string; data: Record<string, Scalar> }[] = [
      { type: 'card', data: { art: 'art/harvest.svg' } },
      { type: 'card', data: { art: 'art/raid.svg' } },
      { type: 'card', data: { art: 'art/harvest.svg' } },
      // A field may name an image in the assets file, or its file; neither is listed.
      { type: 'card', data: { art: 'named-art' } },
      { type: 'card', data: { art: 'assets/named.svg' } },
      { type: 'card', data: {} },
    ];
    expect(fileImages({ card, board }, components, assets)).toEqual([
      { file: 'frame.svg', shownBy: ['Action card'] },
      { file: 'art/harvest.svg', shownBy: ['Action card'] },
      { file: 'art/raid.svg', shownBy: ['Action card'] },
      // A type with no components yet still shows the paths its layers name.
      { file: 'assets/board-art.svg', shownBy: ['board'] },
    ]);
  });

  it('names every type that shows a file', () => {
    const both = {
      ...board,
      id: 'other',
      name: 'Other',
      face: { layers: [{ image: 'frame.svg' }] },
    };
    expect(fileImages({ card, other: both }, [], assets)).toEqual([
      { file: 'frame.svg', shownBy: ['Action card', 'Other'] },
    ]);
  });
});
