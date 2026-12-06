import { describe, expect, it } from 'vitest';
import { savedStatus } from '../../../src/design/project/status';

describe('savedStatus', () => {
  it('is loading until the file picked is in', () => {
    expect(savedStatus(false, false, 'saved')).toBe('loading');
  });

  it('is not saved when text was typed while a save was on its way', () => {
    expect(savedStatus(true, true, 'saved')).toBe('unsaved');
  });

  it('is saved when the typing came back to what the file holds', () => {
    expect(savedStatus(true, false, 'unsaved')).toBe('saved');
  });

  it('keeps a failure or a conflict as it is', () => {
    expect(savedStatus(true, true, 'failed')).toBe('failed');
    expect(savedStatus(true, true, 'conflict')).toBe('conflict');
  });
});
