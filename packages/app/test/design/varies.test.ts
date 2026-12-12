import type { ComponentType } from '@trayful/formats/browser';
import { describe, expect, it } from 'vitest';
import type { BoxComponent } from '../../src/design/api';
import { itemsVary, playerless, variesAt } from '../../src/design/varies';

const card = {
  id: 'card',
  is: 'piece',
  size: [63, 88],
  fields: { suit: 'color', title: 'string' },
  face: {
    fill: '{{suit}}',
    stroke: '#000000',
    image: { asset: 'art', tile: 'instance' },
    labels: [{ field: 'title', at: [5, 5] }],
    layers: [{ shape: 'rect', at: [0, 0], size: [10, 10], fill: '#ffffff' }],
  },
  flippable: true,
  back: { fill: '{{player}}', image: { asset: 'art', tile: 2 } },
} as ComponentType;

describe('what changes between variants', () => {
  it('is a template, a label of a field, or a tile each component picks', () => {
    expect(variesAt(card, ['face', 'fill'])).toBe('field');
    expect(variesAt(card, ['face', 'labels', 0, 'field'])).toBe('field');
    expect(variesAt(card, ['face', 'image'])).toBe('field');
  });

  it('is by player for the player colour alone', () => {
    expect(variesAt(card, ['back', 'fill'])).toBe('player');
  });

  it('is nothing for a plain value, a chosen tile or a missing one', () => {
    expect(variesAt(card, ['face', 'stroke'])).toBeUndefined();
    expect(variesAt(card, ['back', 'image'])).toBeUndefined();
    expect(variesAt(card, ['face', 'corner'])).toBeUndefined();
  });

  it('marks the drawing of a side when any layer or label on it reads a field', () => {
    expect(itemsVary(card, 'front')).toBe(true);
    expect(itemsVary({ ...card, face: { layers: card.face?.layers } }, 'front')).toBe(false);
    const drawn = {
      ...card,
      face: { layers: [{ text: 'The {{title}}', at: [0, 0] }] },
    } as ComponentType;
    expect(itemsVary(drawn, 'front')).toBe(true);
  });
});

describe('a component in its player colour', () => {
  const marker = { id: 'marker', type: 'marker', data: {} } satisfies BoxComponent;

  it('is drawn grey when none of it in the box has a player', () => {
    expect(playerless(card, [{ ...marker, type: 'card' }])).toBe(true);
    expect(playerless(card, [{ ...marker, type: 'card', data: { player: 'red' } }])).toBe(false);
  });

  it('says nothing before the box holds any of it', () => {
    expect(playerless(card, [marker])).toBe(false);
  });
});
