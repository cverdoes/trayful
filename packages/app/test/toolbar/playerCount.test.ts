import type { ProjectView, TableView } from '@trayful/core';
import { describe, expect, it } from 'vitest';
import {
  countChoices,
  countedSetup,
  countForSeated,
  seatedCount,
} from '../../src/toolbar/playerCount';

const view = {
  setups: [
    { id: 'farms', name: 'Farms', players: { min: 2, max: 4 } },
    { id: 'plain', name: 'Plain' },
  ],
} as unknown as ProjectView;

function table(setup: TableView['setup'], sitting: string[]): TableView {
  const seats = ['red', 'green', 'blue', 'yellow'].map((id, i) => ({
    id,
    name: id,
    seat: true,
    ...(sitting[i] ? { player: sitting[i] } : {}),
  }));
  return { setup, surfaces: seats, objects: {} } as unknown as TableView;
}

describe('the player count of a table', () => {
  it('is known for a table set up with a setup that takes a count', () => {
    expect(countedSetup(view, table({ name: 'farms', players: 3 }, []))?.players).toBe(3);
    expect(countedSetup(view, table({ name: 'plain' }, []))).toBeUndefined();
    expect(countedSetup(view, table(false, []))).toBeUndefined();
  });

  it('offers to set up for the players seated, when the setup takes that many', () => {
    const farms = { name: 'farms', players: 2 };
    expect(seatedCount(table(farms, ['ann', 'bo', 'cy']))).toBe(3);
    expect(countForSeated(view, table(farms, ['ann', 'bo', 'cy']))).toBe(3);
    expect(countForSeated(view, table(farms, ['ann', 'bo']))).toBeUndefined();
    expect(countForSeated(view, table(farms, ['ann']))).toBeUndefined();
    expect(countForSeated(view, table({ name: 'plain' }, ['ann', 'bo', 'cy']))).toBeUndefined();
  });

  it('gives the counts a setup is for as choices', () => {
    expect(countChoices({ min: 1, max: 2 })).toEqual([
      { value: '1', label: '1 player' },
      { value: '2', label: '2 players' },
    ]);
    expect(countChoices(undefined)).toEqual([]);
  });
});
