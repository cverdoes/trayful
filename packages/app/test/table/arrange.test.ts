import type { TableState } from '@trayful/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { arrangeable, arrangeCommand, positions } from '../../src/table/arrange';
import type { Types } from '../../src/render/geometry';
import { exampleTable } from '../helpers';

/** An object's box: where its top left corner is, and its size (10 by 10 unless given). */
const box = (id: string, x: number, y: number, [w, h] = [10, 10]) => ({ id, x, y, w, h });

describe('arranging the selection', () => {
  const three = [box('a', 0, 0), box('b', 40, 5, [20, 20]), box('c', 100, 30)];

  it('lines objects up along an edge or the middle', () => {
    expect(positions(three, 'left')).toEqual([
      [5, 5],
      [10, 15],
      [5, 35],
    ]);
    expect(positions(three, 'right')).toEqual([
      [105, 5],
      [100, 15],
      [105, 35],
    ]);
    expect(positions(three, 'top').map(([, y]) => y)).toEqual([5, 10, 5]);
    expect(positions(three, 'middle').map(([, y]) => y)).toEqual([20, 20, 20]);
    expect(positions(three, 'centre').map(([x]) => x)).toEqual([55, 55, 55]);
    expect(positions(three, 'bottom').map(([, y]) => y)).toEqual([35, 30, 35]);
  });

  it('spaces objects out evenly between the first and the last, in their order', () => {
    // 110 across, 40 of objects: 35 between each.
    expect(positions(three, 'across').map(([x]) => x)).toEqual([5, 55, 105]);
    expect(positions(three, 'down').map(([, y]) => y)).toEqual([5, 20, 35]);
  });

  it('lays objects out in a grid in reading order, from the top left', () => {
    const four = [box('d', 50, 50), box('a', 0, 0), box('b', 30, 0), box('c', 0, 30)];
    expect(positions(four, 'grid')).toEqual([
      [20, 20],
      [5, 5],
      [20, 5],
      [5, 20],
    ]);
  });

  it('sends one arrange command, or none when nothing would move', () => {
    expect(arrangeCommand(three, 'left')).toEqual({
      type: 'arrange',
      ids: ['a', 'b', 'c'],
      at: positions(three, 'left'),
    });
    const lined = [box('a', 0, 0), box('b', 0, 20)];
    expect(arrangeCommand(lined, 'left')).toBeUndefined();
  });
});

describe('what can be arranged', () => {
  let table: TableState;
  let types: Types;
  beforeAll(async () => {
    const example = await exampleTable();
    table = example.table;
    types = example.project.types;
  });

  it('is two or more loose objects on one surface', () => {
    expect(arrangeable(table, types, ['worker.red.1', 'worker.red.2'])).toHaveLength(2);
    expect(arrangeable(table, types, ['worker.red.1'])).toBeUndefined();
  });

  it('leaves out locked boards and unknown ids', () => {
    expect(arrangeable(table, types, ['worker.red.1', 'main-board'])).toBeUndefined();
    expect(arrangeable(table, types, ['worker.red.1', 'nope'])).toBeUndefined();
  });
});
