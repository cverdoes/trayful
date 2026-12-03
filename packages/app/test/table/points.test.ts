import { describe, expect, it } from 'vitest';
import { POINT_MS, pointsAfter, stillShowing } from '../../src/table/points';

const pointed = (player: string, surface?: string) => ({
  type: 'pointed' as const,
  player,
  at: [3, 4] as [number, number],
  ...(surface ? { surface } : {}),
});

describe('the spots players point at', () => {
  it('show on the Centre unless they name a surface, each told apart', () => {
    const one = pointsAfter([], pointed('ann'), 0);
    const two = pointsAfter(one, pointed('ann', 'red'), 10);
    expect(two.map((p) => [p.player, p.surface, p.at])).toEqual([
      ['ann', 'centre', [3, 4]],
      ['ann', 'red', [3, 4]],
    ]);
    expect(two[0]!.key).not.toBe(two[1]!.key);
  });

  it('fade after a moment', () => {
    const points = pointsAfter(pointsAfter([], pointed('ann'), 0), pointed('bo'), 1000);
    expect(stillShowing(points, POINT_MS - 1)).toHaveLength(2);
    expect(stillShowing(points, POINT_MS + 1).map((p) => p.player)).toEqual(['bo']);
    expect(pointsAfter(points, pointed('cy'), POINT_MS + 500).map((p) => p.player)).toEqual([
      'bo',
      'cy',
    ]);
  });
});
