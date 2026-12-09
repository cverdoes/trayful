import type { PlaytestLine, TableFile } from '@trayful/formats';
import { describe, expect, it } from 'vitest';
import { turnSummary } from '../../src/play/playtestTurns.js';

/** A time `s` seconds into the playtest. */
const at = (s: number) => new Date(Date.UTC(2026, 11, 9, 12, 0, s)).toISOString();
const start = (turn?: TableFile['turn']): PlaytestLine =>
  ({
    kind: 'start',
    at: at(0),
    players: [{ id: 'ann', name: 'Ann' }],
    state: {
      format: 'trayful/1',
      table: 't',
      seed: 1,
      rng: 1,
      objects: [],
      ...(turn ? { turn } : {}),
    },
  }) as unknown as PlaytestLine;
const turn = (s: number, round?: number, player?: string): PlaytestLine => ({
  kind: 'turn',
  at: at(s),
  ...(round === undefined ? {} : { round }),
  ...(player === undefined ? {} : { player, name: player.toUpperCase() }),
});
const end = (s: number): PlaytestLine => ({ kind: 'end', at: at(s), changes: 0 });

describe('turns in a playtest', () => {
  it('counts each player’s turns, how long they took, and the longest wait between them', () => {
    const summary = turnSummary([
      start({ round: 1, player: 'ann' }),
      turn(30, 1, 'bo'),
      turn(40, 2, 'ann'),
      turn(60, 2, 'bo'),
      turn(100, 3),
      end(130),
    ]);
    expect(summary).toEqual({
      rounds: 3,
      players: [
        { name: 'ANN', turns: 2, averageSeconds: 25, longestWaitSeconds: 10 },
        { name: 'BO', turns: 2, averageSeconds: 25, longestWaitSeconds: 20 },
      ],
    });
  });

  it('keeps one turn given again to the same player, and stops counting when turns stop', () => {
    const summary = turnSummary([
      start(),
      turn(10, 1, 'ann'),
      turn(20, 1, 'ann'),
      turn(40),
      { kind: 'note', at: at(90), player: 'ann', name: 'Ann', text: 'hm', after: 0 },
    ]);
    expect(summary).toEqual({
      rounds: 1,
      players: [{ name: 'ANN', turns: 1, averageSeconds: 30 }],
    });
  });

  it('runs to the last line of a playtest still recording, and is nothing without turns', () => {
    expect(turnSummary([start(), turn(10, 1, 'ann'), turn(25, 1, 'ann')])).toMatchObject({
      players: [{ turns: 1, averageSeconds: 15 }],
    });
    expect(turnSummary([start(), end(10)])).toBeUndefined();
    expect(turnSummary([])).toBeUndefined();
  });
});
