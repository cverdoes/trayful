import { describe, expect, it } from 'vitest';
import { imageChoices } from '../../../src/design/tray/ImageCell';

describe('imageChoices', () => {
  it('offers the named images first, then the paths other designs use, once each', () => {
    expect(
      imageChoices(
        ['moon', 'sun'],
        ['assets/raid.svg', undefined, 'assets/harvest.svg', 'assets/raid.svg', '', 3, 'moon'],
      ),
    ).toEqual(['moon', 'sun', 'assets/harvest.svg', 'assets/raid.svg']);
  });
});
