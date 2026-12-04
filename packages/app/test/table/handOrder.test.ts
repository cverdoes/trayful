import { describe, expect, it } from 'vitest';
import { movedInHand, orderHand, sortedHand } from '../../src/table/handOrder';

const hand = ['a', 'b', 'c', 'd'];

describe('putting a hand in order', () => {
  it('moves a card just before another, or to the end', () => {
    expect(movedInHand(hand, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(movedInHand(hand, 'a', 'd')).toEqual(['b', 'c', 'a', 'd']);
    expect(movedInHand(hand, 'b', undefined)).toEqual(['a', 'c', 'd', 'b']);
  });

  it('changes nothing for a card dropped where it is, or not in the hand', () => {
    expect(movedInHand(hand, 'b', 'b')).toBeUndefined();
    expect(movedInHand(hand, 'b', 'c')).toBeUndefined();
    expect(movedInHand(hand, 'd', undefined)).toBeUndefined();
    expect(movedInHand(hand, 'x', 'a')).toBeUndefined();
    expect(movedInHand(hand, 'a', 'x')).toBeUndefined();
  });

  it('sorts cards of a kind together, by their numbers', () => {
    expect(sortedHand(['card.raid.10', 'card.harvest.1', 'card.raid.2', 'card.harvest.3'])).toEqual(
      ['card.harvest.1', 'card.harvest.3', 'card.raid.2', 'card.raid.10'],
    );
    expect(sortedHand(['a.1', 'a.2'])).toBeUndefined();
  });

  it('is one order command for the player’s hand', () => {
    expect(orderHand('anna', ['b', 'a'])).toEqual({
      type: 'order',
      id: 'hand:anna',
      items: ['b', 'a'],
    });
  });
});
