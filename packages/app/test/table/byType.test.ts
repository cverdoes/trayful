import type { TableState } from '@trayful/core';
import type { ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { piecesOfType, typeOfSelection } from '../../src/table/byType';
import { after, exampleTable } from '../helpers';

let project: ResolvedProject;
let table: TableState;

beforeAll(async () => {
  ({ project, table } = await exampleTable());
});

/** The id of an object on the example table that is a piece of `type`, lying on the table. */
function looseOf(state: TableState, type: string): string {
  const piece = Object.values(state.objects).find(
    (o) => o.kind === 'piece' && o.type === type && !o.parent && !o.hand && !o.bag,
  );
  if (!piece) throw new Error(`No loose ${type} on the table.`);
  return piece.id;
}

/** The id of a stack on the example table holding pieces of `type`. */
function stackOf(state: TableState, type: string): string {
  const piece = Object.values(state.objects).find(
    (o) => o.kind === 'piece' && o.type === type && o.parent,
  );
  if (piece?.kind !== 'piece' || !piece.parent) throw new Error(`No stack of ${type}.`);
  return piece.parent;
}

describe('typeOfSelection', () => {
  it('names the component of the first selected piece', () => {
    expect(typeOfSelection(table, [looseOf(table, 'worker')])).toBe('worker');
  });

  it('names the component of the top piece of a selected stack', () => {
    const deck = stackOf(table, 'action-card');
    expect(typeOfSelection(table, [deck])).toBe('action-card');
  });

  it('skips ids that are no longer on the table, and has nothing for an empty selection', () => {
    expect(typeOfSelection(table, ['gone', looseOf(table, 'worker')])).toBe('worker');
    expect(typeOfSelection(table, [])).toBeUndefined();
  });
});

describe('piecesOfType', () => {
  it('finds the loose pieces of a component', () => {
    const workers = piecesOfType(table, 'worker');
    expect(workers).toContain(looseOf(table, 'worker'));
    expect(workers.every((id) => table.objects[id]?.kind === 'piece')).toBe(true);
  });

  it('finds the stack that holds a component once, beside its loose pieces', () => {
    const cards = piecesOfType(table, 'action-card');
    const deck = stackOf(table, 'action-card');
    expect(cards.filter((id) => id === deck)).toEqual([deck]);
    expect(cards).toContain(looseOf(table, 'action-card'));
  });

  it('leaves out pieces in a hand', () => {
    const worker = looseOf(table, 'worker');
    const held = after(project, table, { type: 'move', ids: [worker], to: 'hand:alice' });
    expect(piecesOfType(held, 'worker')).not.toContain(worker);
  });

  it('finds nothing for a component with no pieces', () => {
    expect(piecesOfType(table, 'no-such-type')).toEqual([]);
  });
});
