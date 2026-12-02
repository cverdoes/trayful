import { describe, expect, it } from 'vitest';
import { nextActivity, rolledText, type ShownActivity } from '../src/rolls';

const shown = (text: string, at: number, name = 'Bo'): ShownActivity => ({
  text,
  name,
  agent: false,
  at,
});

describe('rolledText', () => {
  it('lists what came up, with the total when every die shows a number', () => {
    expect(rolledText(['4'])).toBe('rolled 4');
    expect(rolledText(['4', '2'])).toBe('rolled 4 and 2 (6)');
    expect(rolledText(['1', '2', '3'])).toBe('rolled 1, 2 and 3 (6)');
    expect(rolledText(['sun', '2'])).toBe('rolled sun and 2');
  });
});

describe('nextActivity', () => {
  it('joins rolls by one player that come close together', () => {
    const first = nextActivity(undefined, shown('rolled 4', 1000));
    const second = nextActivity(first, shown('rolled 2', 1200));
    expect(second.text).toBe('rolled 4 and 2 (6)');
    expect(nextActivity(second, shown('rolled 5', 1400)).text).toBe('rolled 4, 2 and 5 (11)');
  });

  it('keeps rolls apart when they are by someone else, later, or not rolls', () => {
    const first = shown('rolled 4', 1000);
    expect(nextActivity(first, shown('rolled 2', 1200, 'Anna')).text).toBe('rolled 2');
    expect(nextActivity(first, shown('rolled 2', 5000)).text).toBe('rolled 2');
    expect(nextActivity(shown('flipped 1 piece', 1000), shown('rolled 2', 1200)).text).toBe(
      'rolled 2',
    );
    expect(nextActivity(first, shown('flipped 1 piece', 1200)).text).toBe('flipped 1 piece');
    expect(nextActivity(first, shown('rolled', 1200)).text).toBe('rolled');
    expect(nextActivity(first, shown('rolled 2 dice', 1200)).text).toBe('rolled 2 dice');
  });
});
