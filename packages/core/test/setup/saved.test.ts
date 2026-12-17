import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand } from '../../src/commands/index.js';
import { setupOf } from '../../src/setup/saved.js';
import { createTable } from '../../src/setup/create.js';
import type { TableState } from '../../src/table/state.js';
import { examplePath } from '../paths.js';

let project: ResolvedProject;
let table: TableState;

beforeAll(async () => {
  const result = await loadProject(examplePath('harvest-moon'));
  project = result.project!;
  table = createTable(project, { name: 't', seed: 3 });
});

const stepsFor = (state: TableState) => setupOf(state, project.types, 'Saved').setup.steps;

describe('setupOf', () => {
  it('places the board first, locked, and the deck shuffled face down where it lies', () => {
    const steps = stepsFor(table);
    expect(steps[0]).toEqual({ place: 'main-board', at: [0, 0], lock: true });
    expect(steps).toContainEqual({
      place: { deck: 'actions' },
      at: [350, -130],
      face: 'down',
      shuffle: true,
    });
  });

  it('places the cards of a pile made on the table one by one, bottom first', () => {
    const cards = ['action-card.storm', 'action-card.plough.1'];
    const piled = applyCommand(
      table,
      { type: 'stack', ids: [cards[1]!], onto: cards[0]! },
      project.types,
    );
    const pile = Object.values(piled.objects).find((o) => o.kind === 'stack' && !o.name)!;
    const steps = stepsFor(piled).filter((s) => 'place' in s && cards.includes(s.place as string));
    expect(steps.map((s) => 'place' in s && s.place)).toEqual(
      pile.kind === 'stack' ? pile.items : [],
    );
    expect(steps.map((s) => 'at' in s && s.at)).toEqual(steps.map(() => pile.snap));
  });

  it('says where a turned piece on another surface lies, and puts bagged pieces back in their bag', () => {
    const worker = table.objects['worker.red.1']!;
    const state: TableState = {
      ...table,
      surfaces: [{ id: 'red', name: 'Red farm', seat: true, color: 'red' }],
      objects: {
        ...table.objects,
        'worker.red.1': { ...worker, surface: 'red', pos: [10.04, 20], rot: 90, snap: undefined },
        'worker.red.2': { ...table.objects['worker.red.2']!, bag: 'pouch/inside' } as never,
      },
    };
    const saved = setupOf(state, project.types, 'Saved');
    expect(saved.setup.surfaces).toEqual([
      { id: 'red', name: 'Red farm', seat: true, color: 'red' },
    ]);
    expect(saved.setup.steps).toContainEqual({
      place: 'worker.red.1',
      at: [10, 20],
      surface: 'red',
      rot: 90,
    });
    expect(saved.setup.steps.at(-1)).toEqual({ place: 'worker.red.2', at: 'pouch/inside' });
    expect(saved.inHands).toBe(0);
  });
});
