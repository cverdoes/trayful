import type { Command, PlayerInfo, TableView } from '@trayful/core';
import { describe, expect, it } from 'vitest';
import { endTurnHint, startTurns, turnItems, turnSeat, whoseTurn } from '../../src/turns/turns';

const noop = () => undefined;
const player = (id: string, more: Partial<PlayerInfo> = {}): PlayerInfo => ({
  id,
  name: id.toUpperCase(),
  color: '#123456',
  kind: 'person',
  role: 'guest',
  online: true,
  ...more,
});
const players = [
  player('ann'),
  player('bo'),
  player('ref', { role: 'engine' }),
  player('cy', { online: false }),
];
const table = (more: Partial<TableView> = {}): TableView => ({
  format: 'trayful/1',
  table: 't',
  seed: 0,
  rng: 0,
  objects: {},
  hands: {},
  bags: {},
  ...more,
});
const seats = [
  { id: 'red', name: 'Red', seat: true, player: 'ann' },
  { id: 'blue', name: 'Blue', seat: true, player: 'bo' },
];

describe('starting turns', () => {
  it('starts with the seats when anyone sits', () => {
    expect(startTurns(table({ surfaces: seats }), players)).toEqual({ type: 'setTurn', round: 1 });
  });

  it('goes round the people here while nobody sits, leaving out engines and those away', () => {
    expect(startTurns(table(), players)).toEqual({
      type: 'setTurn',
      round: 1,
      order: ['ann', 'bo'],
    });
    expect(startTurns(table(), [])).toEqual({ type: 'setTurn', round: 1 });
  });
});

describe('whose turn the chip shows', () => {
  it('says "Your turn", a name, or everyone', () => {
    const bo = table({ turn: { round: 2, player: 'bo' } });
    expect(whoseTurn(bo, players, 'bo')).toBe('Your turn');
    expect(whoseTurn(bo, players, 'ann')).toBe('BO');
    expect(whoseTurn(table({ turn: { round: 2, player: 'zed' } }), players)).toBe('zed');
    expect(whoseTurn(table({ turn: { round: 2 } }), players)).toBe('Everyone');
  });

  it('says what End turn does', () => {
    const at = (turn: TableView['turn']) => table({ surfaces: seats, turn });
    expect(endTurnHint(at({ round: 1, player: 'ann' }), players)).toBe('Pass the turn to BO');
    expect(endTurnHint(at({ round: 1, player: 'bo' }), players)).toBe(
      'Pass the turn to ANN, round 2',
    );
    expect(endTurnHint(at({ round: 1 }), players)).toBe('Start round 2');
    expect(endTurnHint(table({ turn: { round: 1, player: 'ann' } }), players)).toMatch(
      /no one to pass the turn to/,
    );
  });

  it('rings the seat of the player whose turn it is', () => {
    expect(turnSeat(table({ surfaces: seats, turn: { round: 1, player: 'bo' } }))).toBe('blue');
    expect(turnSeat(table({ surfaces: seats, turn: { round: 1 } }))).toBeUndefined();
    expect(turnSeat(table({ surfaces: seats }))).toBeUndefined();
  });
});

describe('the turn menu', () => {
  it('offers to end the turn, give it to anyone else, start a round or stop', () => {
    const sent: Command[] = [];
    const items = turnItems(
      table({ surfaces: seats, turn: { round: 3, player: 'ann' } }),
      players,
      (command) => sent.push(command),
    );
    expect(items.map((item) => item.label)).toEqual([
      'End turn',
      "Make it BO's turn",
      "Make it everyone's turn",
      'Start round 4',
      'Stop keeping turns',
    ]);
    for (const item of items) item.onSelect();
    expect(sent).toEqual([
      { type: 'endTurn' },
      { type: 'setTurn', player: 'bo' },
      { type: 'setTurn', everyone: true },
      { type: 'setTurn', round: 4 },
      { type: 'stopTurns' },
    ]);
  });

  it("offers each player on everyone's turn, and nothing while nobody keeps turns", () => {
    const labels = turnItems(table({ turn: { round: 1, order: ['bo'] } }), players, noop).map(
      (item) => item.label,
    );
    expect(labels).toEqual([
      'End turn',
      "Make it BO's turn",
      "Make it ANN's turn",
      'Start round 2',
      'Stop keeping turns',
    ]);
    expect(turnItems(table(), players, noop)).toEqual([]);
  });
});
