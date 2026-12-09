import type { Activity, Command, TableState, TableView } from '@trayful/core';
import { describe, expect, it } from 'vitest';
import {
  activityFor,
  activityText,
  landedText,
  motionOf,
  namedFor,
  originsOf,
} from '../../src/play/activity.js';

describe('activityText', () => {
  it('says what a command did without naming any piece', () => {
    const cases: [Command, string][] = [
      [{ type: 'move', ids: ['a', 'b'], by: [1, 1] }, 'moved 2 pieces'],
      [{ type: 'flip', ids: ['a'] }, 'flipped 1 piece'],
      [{ type: 'rotate', ids: ['a'], steps: 1 }, 'turned 1 piece'],
      [{ type: 'stack', ids: ['a', 'b'], onto: 'c' }, 'stacked 2 pieces'],
      [{ type: 'draw', from: 'deck', to: [0, 0] }, 'drew 1 piece'],
      [{ type: 'draw', from: 'sack/bag', to: 'hand:bo' }, 'drew 1 piece from a bag into a hand'],
      [
        { type: 'draw', from: 'deck:actions', count: 2, bottom: true, to: [0, 0] },
        'drew 2 pieces from the bottom of a pile',
      ],
      [{ type: 'deal', from: 'deck', to: [[0, 0]], count: 3 }, 'dealt 3 pieces each'],
      [{ type: 'take', id: 'a', to: [0, 0] }, 'took a piece from a pile'],
      [{ type: 'layout', id: 'deck', layout: 'fan' }, 'spread out a pile'],
      [{ type: 'shuffle', id: 'deck' }, 'shuffled a pile'],
      [{ type: 'order', id: 'hand:bo', items: [] }, 'put their hand in a new order'],
      [{ type: 'roll', id: 'd6' }, 'rolled'],
      [{ type: 'setValue', id: 'coins', value: 3 }, 'set a value'],
      [{ type: 'lock', ids: ['a'], locked: false }, 'unlocked 1 piece'],
      [{ type: 'mark', at: 's/b/0', stamp: 'x' }, 'stamped a box'],
      [{ type: 'mark', at: 's/b/0', text: '4' }, 'wrote in a box'],
      [{ type: 'erase', at: 's/b/0' }, 'erased a box'],
      [{ type: 'move', ids: ['a'], to: 'surface:red' }, 'moved 1 piece to red'],
      [{ type: 'move', ids: ['a'], to: [0, 0], surface: 'red' }, 'moved 1 piece to red'],
      [{ type: 'addSurface', id: 'red' }, 'added surface red'],
      [{ type: 'editSurface', id: 'red', name: 'Red' }, 'changed surface red'],
      [{ type: 'removeSurface', id: 'red', to: 'centre' }, 'removed surface red'],
      [{ type: 'sit', surface: 'red', player: 'bo' }, 'seated a player at red'],
      [{ type: 'sit', surface: 'red' }, 'stood someone up from red'],
      [{ type: 'endTurn' }, 'ended a turn'],
      [{ type: 'setTurn', player: 'bo' }, 'set whose turn it is'],
      [{ type: 'stopTurns' }, 'stopped keeping turns'],
      [{ type: 'other' } as unknown as Command, 'changed the table'],
    ];
    for (const [command, text] of cases) expect(activityText(command)).toBe(text);
  });

  it('names whose hand pieces went into', () => {
    const whose = (player: string) => (player === 'ann' ? 'their' : `${player}'s`);
    expect(activityText({ type: 'move', ids: ['a'], to: 'hand:ann' }, whose)).toBe(
      'moved 1 piece into their hand',
    );
    expect(activityText({ type: 'draw', from: 'deck', count: 2, to: 'hand:bo' }, whose)).toBe(
      "drew 2 pieces into bo's hand",
    );
    expect(activityText({ type: 'sit', surface: 'red', player: 'ann' }, whose)).toBe(
      'sat down at red',
    );
    expect(activityText({ type: 'sit', surface: 'red', player: 'bo' }, whose)).toBe(
      'seated bo at red',
    );
    expect(activityText({ type: 'take', id: 'a', to: 'hand:bo' })).toBe(
      'took a piece from a pile into a hand',
    );
  });
});

describe('landedText', () => {
  const die = (more: Record<string, unknown>) =>
    ({
      objects: { d6: { kind: 'piece', id: 'd6', type: 'd6', value: 4, ...more } },
    }) as unknown as TableState;

  it('says what came up on a die everyone can see', () => {
    expect(landedText('rolled', { type: 'roll', id: 'd6' }, die({}))).toBe('rolled 4');
    expect(landedText('rolled', { type: 'roll', id: 'd6' }, die({ value: 'sun' }))).toBe(
      'rolled sun',
    );
  });

  it('keeps the value of a die in a hand or a bag to itself', () => {
    expect(landedText('rolled', { type: 'roll', id: 'd6' }, die({ hand: 'bo' }))).toBe('rolled');
    expect(landedText('rolled', { type: 'roll', id: 'd6' }, die({ bag: 'sack' }))).toBe('rolled');
  });

  it('leaves the words for other changes as they are', () => {
    expect(landedText('flipped 1 piece', { type: 'flip', ids: ['d6'] }, die({}))).toBe(
      'flipped 1 piece',
    );
    expect(landedText('rolled', { type: 'roll', id: 'gone' }, die({}))).toBe('rolled');
  });
});

describe('the words for a turn', () => {
  const at = (turn: TableState['turn']) => ({ objects: {}, turn }) as unknown as TableState;
  const name = (id: string) => id.toUpperCase();

  it('says whose turn it is now, by name, and the round', () => {
    expect(
      landedText('ended a turn', { type: 'endTurn' }, at({ round: 2, player: 'bo' }), name),
    ).toBe('passed the turn to BO, round 2');
    expect(landedText('ended a turn', { type: 'endTurn' }, at({ round: 3 }), name)).toBe(
      'started round 3',
    );
    expect(landedText('set', { type: 'setTurn' }, at({ round: 1, player: 'ann' }), name)).toBe(
      "made it ANN's turn, round 1",
    );
    expect(landedText('set', { type: 'setTurn', everyone: true }, at({ round: 4 }))).toBe(
      "made it everyone's turn, round 4",
    );
  });
});

describe('motionOf', () => {
  it('has tables show the dice that were rolled tumble and the piles shuffled riffle', () => {
    expect(
      motionOf([
        { type: 'roll', id: 'd6.1' },
        { type: 'flip', ids: ['a'] },
        { type: 'roll', id: 'd6.2' },
      ]),
    ).toEqual({ kind: 'roll', ids: ['d6.1', 'd6.2'] });
    expect(motionOf([{ type: 'shuffle', id: 'deck' }])).toEqual({ kind: 'shuffle', ids: ['deck'] });
    expect(motionOf([{ type: 'flip', ids: ['a'] }])).toBeUndefined();
  });
});

describe('activityFor', () => {
  const view = { objects: { 'd6.1': {} } } as unknown as TableView;

  it('shows each viewer only the rolls of pieces they can see', () => {
    const rolled = {
      by: 'person',
      text: 'rolled',
      motion: { kind: 'roll', ids: ['d6.1', 'd6.2'] },
    };
    expect(activityFor(rolled as Activity, view).motion).toEqual({ kind: 'roll', ids: ['d6.1'] });
    const hidden = { ...rolled, motion: { kind: 'roll', ids: ['d6.2'] } } as Activity;
    expect(activityFor(hidden, view)).toEqual({ by: 'person', text: 'rolled' });
  });
});

describe('where pieces came from', () => {
  const piece = (id: string, extra: object = {}) => ({ kind: 'piece', id, ...extra });
  const state = (...objects: { id: string }[]) =>
    ({ objects: Object.fromEntries(objects.map((o) => [o.id, o])) }) as unknown as TableState;

  it('names the stack each piece left', () => {
    const before = state(
      piece('a', { parent: 'deck' }),
      piece('b', { parent: 'deck' }),
      piece('c'),
    );
    const after = state(piece('a'), piece('b', { parent: 'deck' }), piece('c', { parent: 'deck' }));
    expect(originsOf(before, after)).toEqual({ a: 'deck' });
  });

  it('tells each viewer only about pieces they see, by the names they know them by', () => {
    const view = { objects: { 'hidden-1': {}, b: {} } } as unknown as TableView;
    const activity = { by: 'agent', text: 'dealt', from: { a: 'deck', b: 'deck', c: 'deck' } };
    const names = (id: string) => (id === 'a' ? 'hidden-1' : id);
    expect(activityFor(activity as Activity, view, names).from).toEqual({
      'hidden-1': 'deck',
      b: 'deck',
    });
    const unseen = { ...activity, from: { c: 'deck' } } as Activity;
    expect(activityFor(unseen, view, names)).toEqual({ by: 'agent', text: 'dealt' });
  });

  it('calls a piece hidden from a viewer by its stand-in', () => {
    const table = state(piece('a', { face: 'down' }), piece('b', { face: 'up' }));
    const aliases = { alias: (id: string) => `hidden-${id}`, resolve: () => undefined };
    expect(namedFor(table, 'a', 'bea', aliases)).toBe('hidden-a');
    expect(namedFor(table, 'b', 'bea', aliases)).toBe('b');
  });
});
