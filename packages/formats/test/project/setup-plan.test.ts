import { describe, expect, it } from 'vitest';
import {
  planSetup,
  playerRange,
  rangeText,
  seatHand,
  seatOfHand,
  seatsInPlay,
} from '../../src/project/setup-plan.js';
import type { SetupFile } from '../../src/schemas/index.js';

const seats = [
  { id: 'red', name: 'Red farm', color: 'red' },
  { id: 'green' },
  { id: 'blue' },
  { id: 'yellow' },
];

const farms: SetupFile = {
  kind: 'setup',
  players: { min: 2, max: 4 },
  seats,
  surfaces: [{ id: 'box', name: 'Box' }],
  steps: [
    { place: 'main-board', at: [0, 0] },
    { deal: { from: 'actions', to: 'main-board/market', count: { 2: 3, 3: 4, 4: 5 } } },
    { for: 'seat', place: 'worker.{seat}', at: [0, 0], surface: '{seat}' },
    { for: 'other-seats', place: 'worker.{seat}', at: 'surface:box' },
    { for: 'seat', place: 'sheet.{n}', at: [0, 0], players: [3, 4] },
  ],
};

/** What each planned step does, by the index of the step in the file, with places in words. */
function placed(players: number, taken?: string[]) {
  const plan = planSetup(farms, { players, taken: taken && new Set(taken) });
  return plan.steps.map(({ step, index }) => [index, 'place' in step ? inWords(step) : step]);
}

function inWords(step: { place: unknown; at: unknown; surface?: string }): string {
  const on = step.surface ? ` on ${step.surface}` : '';
  return `${String(step.place)} at ${String(step.at)}${on}`;
}

describe('how many players a setup is for', () => {
  it('is its "players", or as many as it has seats, or nothing', () => {
    expect(playerRange({ players: 3 })).toEqual({ min: 3, max: 3 });
    expect(playerRange({ players: { min: 2, max: 4 }, seats })).toEqual({ min: 2, max: 4 });
    expect(playerRange({ seats })).toEqual({ min: 4, max: 4 });
    expect(playerRange({})).toBeUndefined();
    expect(rangeText({ min: 2, max: 4 })).toBe('2 to 4');
    expect(rangeText({ min: 3, max: 3 })).toBe('3');
  });
});

describe('the seats in play', () => {
  it('are those taken, then the first free ones, in the order of the seats', () => {
    const ids = (players: number, taken: string[] = []) =>
      seatsInPlay(seats, players, new Set(taken)).map((s) => s.id);
    expect(ids(2)).toEqual(['red', 'green']);
    expect(ids(3, ['yellow'])).toEqual(['red', 'green', 'yellow']);
    expect(ids(2, ['yellow', 'blue', 'green'])).toEqual(['green', 'blue']);
  });
});

describe('planning a setup', () => {
  it('repeats steps for each seat, and picks values for the count', () => {
    expect(placed(2)).toEqual([
      [0, 'main-board at 0,0'],
      [1, { deal: { from: 'actions', to: 'main-board/market', count: 3 } }],
      [2, 'worker.red at 0,0 on red'],
      [2, 'worker.green at 0,0 on green'],
      [3, 'worker.blue at surface:box'],
      [3, 'worker.yellow at surface:box'],
    ]);
    expect(placed(3, ['blue']).slice(2)).toEqual([
      [2, 'worker.red at 0,0 on red'],
      [2, 'worker.green at 0,0 on green'],
      [2, 'worker.blue at 0,0 on blue'],
      [3, 'worker.yellow at surface:box'],
      [4, 'sheet.1 at 0,0'],
      [4, 'sheet.2 at 0,0'],
      [4, 'sheet.3 at 0,0'],
    ]);
  });

  it('makes the seats in play into surfaces before the others', () => {
    const plan = planSetup(farms, { players: 2 });
    expect(plan.players).toBe(2);
    expect(plan.problems).toEqual([]);
    expect(plan.surfaces).toEqual([
      { id: 'red', name: 'Red farm', seat: true, color: 'red' },
      { id: 'green', seat: true },
      { id: 'box', name: 'Box' },
    ]);
  });

  it('starts with the least players, and refuses a count it is not for', () => {
    expect(planSetup(farms).players).toBe(2);
    expect(planSetup(farms, { players: 5 }).problems).toEqual([
      { path: [], message: 'This setup is for 2 to 4 players, not 5.' },
    ]);
    // A guest's message can say anything; the count is saved with the table.
    for (const odd of [2.5, '3' as unknown as number]) {
      expect(planSetup(farms, { players: odd }).problems).toEqual([
        { path: [], message: `${JSON.stringify(odd)} is not a number of players.` },
      ]);
    }
    const plain: SetupFile = { kind: 'setup', steps: [] };
    expect(planSetup(plain).players).toBeUndefined();
    expect(planSetup(plain, { players: 2 }).problems).toEqual([
      { path: [], message: 'This setup does not take a number of players.' },
    ]);
  });
});

describe('dealing into hands', () => {
  it('deals round the seats in play into their hands, which wait for whoever sits there', () => {
    const setup: SetupFile = {
      kind: 'setup',
      seats: [{ id: 'red' }, { id: 'blue' }],
      steps: [{ for: 'seat', deal: { from: 'actions', to: 'hand', count: 3 } }],
    };
    expect(planSetup(setup).steps.map(({ step }) => step)).toEqual([
      {
        deal: {
          from: 'actions',
          to: 'hand:seat:red',
          round: ['hand:seat:red', 'hand:seat:blue'],
          count: 3,
        },
      },
    ]);
    expect(seatHand('red')).toBe('seat:red');
    expect(seatOfHand('seat:red')).toBe('red');
    expect(seatOfHand('ann')).toBeUndefined();
  });
});
