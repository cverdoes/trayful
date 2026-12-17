import { loadProject, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand, type Command } from '../../src/commands/index.js';
import { TableEngine } from '../../src/engine.js';
import { createTable } from '../../src/setup/index.js';
import { fromTableFile, toTableFile, type TableState } from '../../src/table/state.js';
import { turnAfter, turnOrder } from '../../src/table/turns.js';
import { describeTable } from '../../src/views/describe.js';
import { examplePath } from '../paths.js';

let project: ResolvedProject;
let setUp: TableState;

beforeAll(async () => {
  const result = await loadProject(examplePath('harvest-moon'));
  if (!result.project) throw new Error('example project failed to load');
  project = result.project;
  setUp = createTable(project, { name: 'test', seed: 42 });
});

const run = (state: TableState, ...commands: Command[]) =>
  commands.reduce((s, c) => applyCommand(s, c, project.types), state);
const fails = (state: TableState, command: Command) => () => run(state, command);
const seat = (id: string): Command => ({ type: 'addSurface', id, seat: true });
const sit = (surface: string, player: string): Command => ({ type: 'sit', surface, player });
/** A table with Ann at the first seat and Bo at the second, and an empty third. */
const seated = () =>
  run(setUp, seat('red'), seat('blue'), seat('green'), sit('red', 'ann'), sit('blue', 'bo'));

describe('keeping turns', () => {
  it('is off on a new table, and saves nothing', () => {
    expect(setUp.turn).toBeUndefined();
    expect(toTableFile(setUp)).not.toHaveProperty('turn');
  });

  it('starts with the first seated player in round 1, and goes round the seats', () => {
    const started = run(seated(), { type: 'setTurn' });
    expect(started.turn).toEqual({ round: 1, player: 'ann' });
    const bo = run(started, { type: 'endTurn' });
    expect(bo.turn).toEqual({ round: 1, player: 'bo' });
    expect(run(bo, { type: 'endTurn' }).turn).toEqual({ round: 2, player: 'ann' });
  });

  it('follows the seats as people sit down and stand up', () => {
    const started = run(seated(), { type: 'setTurn', player: 'bo' });
    const joined = run(started, sit('green', 'cy'), { type: 'endTurn' });
    expect(joined.turn).toEqual({ round: 1, player: 'cy' });
    const left = run(started, { type: 'sit', surface: 'blue' }, { type: 'endTurn' });
    expect(left.turn).toEqual({ round: 1, player: 'ann' });
  });

  it('goes round the given order while nobody sits', () => {
    const started = run(setUp, { type: 'setTurn', order: ['ann', 'bo', 'ann'] });
    expect(started.turn).toEqual({ round: 1, player: 'ann', order: ['ann', 'bo'] });
    expect(run(started, { type: 'endTurn' }, { type: 'endTurn' }).turn).toEqual({
      round: 2,
      player: 'ann',
      order: ['ann', 'bo'],
    });
  });

  it("makes it everyone's turn, whose end starts the next round", () => {
    const everyone = run(seated(), { type: 'setTurn', everyone: true, round: 3 });
    expect(everyone.turn).toEqual({ round: 3 });
    expect(run(everyone, { type: 'endTurn' }).turn).toEqual({ round: 4 });
    expect(run(setUp, { type: 'setTurn' }).turn).toEqual({ round: 1 });
  });

  it('keeps whose turn it is when only the round is set', () => {
    const state = run(seated(), { type: 'setTurn', player: 'bo' }, { type: 'setTurn', round: 5 });
    expect(state.turn).toEqual({ round: 5, player: 'bo' });
  });

  it('stops, and saves and reads back while kept', () => {
    const started = run(setUp, { type: 'setTurn', order: ['ann', 'bo'] });
    expect(fromTableFile(toTableFile(started)).turn).toEqual(started.turn);
    expect(run(started, { type: 'stopTurns' }).turn).toBeUndefined();
    expect(run(started, { type: 'stopTurns' })).not.toHaveProperty('turn');
  });

  it('refuses what it cannot do, and never touches a piece', () => {
    expect(fails(setUp, { type: 'endTurn' })).toThrow(/Nobody keeps turns/);
    expect(fails(setUp, { type: 'stopTurns' })).toThrow(/Nobody keeps turns/);
    const ann = run(setUp, { type: 'setTurn', player: 'ann' });
    expect(fails(ann, { type: 'endTurn' })).toThrow(/no one to pass the turn to/);
    expect(fails(setUp, { type: 'setTurn', player: 'ann', everyone: true })).toThrow(/not both/);
    expect(fails(setUp, { type: 'setTurn', player: 'Not a player' })).toThrow(/does not name/);
    expect(fails(setUp, { type: 'setTurn', round: 0 })).toThrow(/whole number/);
    const crowd = Array.from({ length: 101 }, (_, i) => `p${i}`);
    expect(fails(setUp, { type: 'setTurn', order: crowd })).toThrow(/at most 100/);
    expect(ann.objects).toEqual(setUp.objects);
  });
});

describe('turn order', () => {
  it('passes a turn on from someone no longer in the order to the first', () => {
    expect(turnAfter({ round: 2, player: 'dee' }, ['ann', 'bo'])).toEqual({
      round: 2,
      player: 'ann',
    });
    expect(turnOrder(run(seated(), sit('green', 'cy')))).toEqual(['ann', 'bo', 'cy']);
  });
});

describe('undoing a turn', () => {
  it('puts the turn back, and is refused once someone changed it since', () => {
    const engine = new TableEngine(seated(), project.types);
    engine.dispatch({ type: 'setTurn' }, 'ann');
    engine.dispatch({ type: 'endTurn' }, 'ann');
    engine.dispatch({ type: 'shuffle', id: 'deck:actions' }, 'cy');
    expect(engine.undo('ann')).toBe(true);
    expect(engine.state.turn).toEqual({ round: 1, player: 'ann' });
    engine.dispatch({ type: 'endTurn' }, 'bo');
    expect(() => engine.undo('ann')).toThrow(/changed/);
    expect(engine.undo('bo')).toBe(true);
    expect(engine.undo('ann')).toBe(true);
    expect(engine.state.turn).toBeUndefined();
  });
});

describe('describing a table with turns', () => {
  it('says whose turn it is, to them as theirs, and that it is only a reminder', () => {
    const started = run(seated(), { type: 'setTurn', player: 'bo', round: 2 });
    expect(describeTable(started, project.types)).toContain(
      "Round 2, bo's turn. Turns are a reminder only: anyone may move at any time. Turn order: ann, bo.",
    );
    expect(describeTable(started, project.types, { viewer: 'bo' })).toContain(
      'Round 2, your turn.',
    );
    expect(describeTable(run(setUp, { type: 'setTurn' }), project.types)).toContain(
      "Round 1, everyone's turn.",
    );
    expect(describeTable(setUp, project.types)).not.toContain('Round');
  });
});
