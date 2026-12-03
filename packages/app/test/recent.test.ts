import { describe, expect, it } from 'vitest';
import { RECENT_MOVES, recentAfter, type RecentMove } from '../src/recent';

const move = (text: string, at: number, name = 'Bo', mine = false): RecentMove => ({
  text,
  name,
  agent: false,
  at,
  mine,
});

describe('the recent moves', () => {
  it('put the newest move first', () => {
    const one = recentAfter([], true, move('moved 1 piece', 0));
    const two = recentAfter(one, true, move('flipped 1 piece', 5000, 'Ann'));
    expect(two.map((m) => `${m.name} ${m.text}`)).toEqual([
      'Ann flipped 1 piece',
      'Bo moved 1 piece',
    ]);
  });

  it('keep only the last few', () => {
    let recent: readonly RecentMove[] = [];
    for (let i = 0; i < RECENT_MOVES + 5; i++)
      recent = recentAfter(recent, true, move(`move ${i}`, i * 5000));
    expect(recent).toHaveLength(RECENT_MOVES);
    expect(recent[0]!.text).toBe(`move ${RECENT_MOVES + 4}`);
  });

  it('join dice rolled together by one player, as the activity line does', () => {
    const one = recentAfter([], true, move('rolled 4', 0));
    expect(recentAfter(one, true, move('rolled 2', 500))).toEqual([
      move('rolled 4 and 2 (6)', 500),
    ]);
    expect(recentAfter(one, true, move('rolled 2', 500, 'Ann'))).toHaveLength(2);
  });

  it('keep moves of their own apart from the same name elsewhere', () => {
    const one = recentAfter([], true, move('rolled 4', 0, 'Bo', true));
    expect(recentAfter(one, true, move('rolled 2', 500, 'Bo', true))[0]).toMatchObject({
      text: 'rolled 4 and 2 (6)',
      mine: true,
    });
  });

  it('start over on another table, and stay the same when nothing happened', () => {
    const one = recentAfter([], true, move('moved 1 piece', 0));
    expect(recentAfter(one, true, undefined)).toBe(one);
    expect(recentAfter(one, false, undefined)).toEqual([]);
    expect(recentAfter(one, false, move('flipped 1 piece', 1))).toHaveLength(1);
  });
});
