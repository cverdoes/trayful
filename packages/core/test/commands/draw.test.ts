import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/commands/index.js';
import { createTable } from '../../src/setup/index.js';
import { checkIntegrity, type Stack, type TableState } from '../../src/table/state.js';
import { examplePath } from '../paths.js';

let project: ResolvedProject;
let setUp: TableState;
const DECK = 'deck:actions';

beforeAll(async () => {
  const result = await loadProject(examplePath('harvest-moon'));
  if (!result.project) throw new Error('example project failed to load');
  project = result.project;
  setUp = createTable(project, { name: 'test', seed: 42 });
});

const run = (state: TableState, command: Command) => applyCommand(state, command, project.types);
const itemsOf = (state: TableState, id = DECK) => (state.objects[id] as Stack).items;

describe('drawing from the bottom of a pile', () => {
  it('takes the bottom cards, the bottom one landing first', () => {
    const [first, second, ...rest] = itemsOf(setUp);
    const after = run(setUp, { type: 'draw', from: DECK, count: 2, bottom: true, to: [0, 300] });
    expect(itemsOf(after)).toEqual(rest);
    const drawn = Object.values(after.objects).find(
      (o) => o.kind === 'stack' && o.items.includes(first!),
    ) as Stack;
    expect(drawn.items).toEqual([first, second]);
    expect(checkIntegrity(after)).toEqual([]);
  });

  it('takes one bottom card into a hand', () => {
    const [bottom] = itemsOf(setUp);
    const after = run(setUp, { type: 'draw', from: DECK, bottom: true, to: 'hand:alice' });
    expect(after.objects[bottom!]).toMatchObject({ hand: 'alice' });
    expect(itemsOf(after)).not.toContain(bottom);
  });

  it('is refused for a bag, which has no bottom', () => {
    expect(() => run(setUp, { type: 'draw', from: 'sack/bag', bottom: true, to: [0, 0] })).toThrow(
      'no bottom',
    );
  });
});
