import { describe, expect, it } from 'vitest';
import { readType } from '../../src/design/yaml';

describe('reading the YAML pane', () => {
  it('gives the type the text describes', () => {
    expect(readType('# A card\nid: card\nis: piece\nsize: [63, 88]\n', 'card')).toEqual({
      type: { id: 'card', is: 'piece', size: [63, 88] },
      problems: [],
    });
  });

  it('says what is wrong with text that does not parse, is not a type, or renames it', () => {
    expect(readType('id: card\n  size: [1', 'card').problems[0]).toMatch(/line/);
    expect(readType('id: card\nis: piece\nsize: big\n', 'card').problems[0]).toMatch(/^size: /);
    expect(readType('id: other\nis: piece\nsize: 10\n', 'card').problems).toEqual([
      'id: this is "card"; rename it with Rename, not here.',
    ]);
  });
});
