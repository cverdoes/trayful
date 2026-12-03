import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/commands/index.js';
import { createTable } from '../../src/setup.js';
import { checkIntegrity, type TableState } from '../../src/table/state.js';
import { examplePath } from '../paths.js';

let project: ResolvedProject;
let setUp: TableState;

beforeAll(async () => {
  const result = await loadProject(examplePath('harvest-moon'));
  if (!result.project) throw new Error('example project failed to load');
  project = result.project;
  setUp = createTable(project, { name: 'test', seed: 42 });
});

const run = (state: TableState, command: Command) => applyCommand(state, command, project.types);

describe('arranging pieces', () => {
  it('moves each object to its own position at once', () => {
    const ids = ['worker.red.1', 'worker.red.2', 'coins'];
    const at: [number, number][] = [
      [10, 20],
      [30, 20],
      [50, 20],
    ];
    const after = run(setUp, { type: 'arrange', ids, at });
    expect(ids.map((id) => after.objects[id]!.pos)).toEqual(at);
    expect(checkIntegrity(after)).toEqual([]);
  });

  it.each<[string, unknown, unknown, string]>([
    ['fewer positions than ids', ['coins', 'worker.red.1'], [[0, 0]], 'for each id'],
    [
      'an id twice',
      ['coins', 'coins'],
      [
        [0, 0],
        [1, 1],
      ],
      'once',
    ],
    ['a bad position', ['coins'], [[0, 0, 0]], '[x, y] pair'],
    ['a locked board', ['main-board'], [[0, 0]], 'is locked'],
  ])('refuses %s', (_, ids, at, message) => {
    const command = { type: 'arrange', ids, at } as Command;
    expect(() => run(setUp, command)).toThrow(message);
  });

  it('refuses a card in a pile', () => {
    const deck = setUp.objects['deck:actions'];
    const card = deck?.kind === 'stack' ? deck.items[0]! : '';
    expect(() => run(setUp, { type: 'arrange', ids: [card], at: [[0, 0]] })).toThrow(
      'inside stack',
    );
  });
});
