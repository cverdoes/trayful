import { describe, expect, it } from 'vitest';
import { likelyPaper } from '../../src/print/paper';

describe('likelyPaper', () => {
  it('picks Letter for a browser set to a Letter country', () => {
    expect(likelyPaper(['en-US', 'en'])).toBe('letter');
    expect(likelyPaper(['es_MX'])).toBe('letter');
  });

  it('picks A4 for the rest of the world', () => {
    expect(likelyPaper(['sv-SE', 'en-US'])).toBe('a4');
    expect(likelyPaper(['en-GB'])).toBe('a4');
  });

  it('looks past languages that name no country, and falls back to A4', () => {
    expect(likelyPaper(['en', 'en-CA'])).toBe('letter');
    expect(likelyPaper(['en', 'zh-Hant'])).toBe('a4');
    expect(likelyPaper([])).toBe('a4');
  });
});
