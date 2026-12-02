import { describe, expect, it } from 'vitest';
import { isModeKey } from '../src/modes';

const press = (key: string, extra: Partial<KeyboardEvent> = {}) =>
  isModeKey({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    isComposing: false,
    ...extra,
  });

describe('isModeKey', () => {
  it('switches modes with M, with or without Shift', () => {
    expect([press('m'), press('M')]).toEqual([true, true]);
  });

  it('leaves M with Ctrl, Cmd or Alt to the browser', () => {
    expect([
      press('m', { ctrlKey: true }),
      press('m', { metaKey: true }),
      press('m', { altKey: true }),
    ]).toEqual([false, false, false]);
  });

  it('does not switch back and forth while M is held down, or mid-composition', () => {
    expect([press('m', { repeat: true }), press('m', { isComposing: true })]).toEqual([
      false,
      false,
    ]);
  });

  it('ignores other keys', () => {
    expect([press('n'), press('Enter')]).toEqual([false, false]);
  });
});
