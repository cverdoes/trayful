import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/commands/index.js';
import { AliasBook, viewFor } from '../../src/views/privacy.js';
import { createTable } from '../../src/setup/index.js';
import { handOf, type TableState } from '../../src/table/state.js';
import { examplePath } from '../paths.js';

const DECK = 'deck:actions';

let project: ResolvedProject;
beforeAll(async () => {
  project = (await loadProject(examplePath('harvest-moon'))).project!;
});

const run = (state: TableState, command: Command) => applyCommand(state, command, project.types);
let counter = 0;
const book = () => new AliasBook(() => String(++counter));

/** A table with one card of the deck lying face up on its own, and that card's id. */
function looseCard(): [TableState, string] {
  let state = createTable(project, { name: 'test', seed: 42, setup: false });
  state = run(state, { type: 'draw', from: DECK, count: 1, to: 'hand:alice' });
  const card = handOf(state, 'alice')[0]!.id;
  return [run(state, { type: 'move', ids: [card], to: [100, 100] }), card];
}

describe('the names a player knows the pieces they turned over by', () => {
  it('follow a card they turn face down to its stand-in, and back to its id', () => {
    const aliases = book();
    const [up, card] = looseCard();
    const flip: Command = { type: 'flip', ids: [card] };

    const down = run(up, flip);
    const toAlias = aliases.follow({ kind: 'apply', command: flip }, down, up, 'alice');
    const alias = toAlias[card]!;
    expect(alias).toMatch(/^hidden-/);
    expect(viewFor(down, 'alice', aliases, project.types).objects[alias]).toBeDefined();

    const again = run(down, flip);
    expect(aliases.follow({ kind: 'apply', command: flip }, again, down, 'alice')).toEqual({
      [alias]: card,
    });
  });

  it('are not worked out for anyone when nobody made the change', () => {
    const [up, card] = looseCard();
    const flip: Command = { type: 'flip', ids: [card] };
    expect(book().follow({ kind: 'apply', command: flip }, run(up, flip), up)).toEqual({});
  });

  it('leave out what the change did not turn over, and what an undo did', () => {
    const aliases = book();
    const [up, card] = looseCard();
    const move: Command = { type: 'move', ids: [card], by: [10, 0] };
    expect(aliases.follow({ kind: 'apply', command: move }, run(up, move), up, 'alice')).toEqual(
      {},
    );
    const flip: Command = { type: 'flip', ids: [card] };
    expect(aliases.follow({ kind: 'undo', command: flip }, run(up, flip), up, 'alice')).toEqual({});
  });
});
