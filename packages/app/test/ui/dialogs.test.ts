import { beforeEach, describe, expect, it } from 'vitest';
import { ask, choose, confirm, fill, settled, useDialogs } from '../../src/ui/dialogs';

beforeEach(() => useDialogs.setState({ open: undefined }));

/** The question open now, as the dialog host sees it. */
const open = () => useDialogs.getState().open;

describe('confirm', () => {
  it('opens a question and gives the answer once it is given', async () => {
    const answer = confirm({ title: 'Delete "token"?', action: 'Delete', danger: true });
    const shown = open();
    expect(shown?.question.title).toBe('Delete "token"?');
    if (shown?.kind !== 'confirm') throw new Error('Expected a yes-or-no question');
    shown.answer(true);
    await expect(answer).resolves.toBe(true);
    expect(open()).toBeUndefined();
  });
});

describe('choose', () => {
  it('gives the way on picked, or nothing when the dialog is closed', async () => {
    const options = [
      { value: 'back', label: 'Go back' },
      { value: 'save', label: 'Save', variant: 'primary' as const },
    ];
    const picked = choose({ title: 'Save?', facts: ['3 moves'], options });
    const first = open();
    if (first?.kind !== 'choice') throw new Error('Expected a choice');
    expect(first.question.facts).toEqual(['3 moves']);
    first.answer('save');
    await expect(picked).resolves.toBe('save');

    const closed = choose({ title: 'Save?', options });
    const second = open();
    if (second?.kind !== 'choice') throw new Error('Expected a choice');
    second.answer(undefined);
    await expect(closed).resolves.toBeUndefined();
  });
});

describe('ask', () => {
  it('gives the text trimmed, or nothing when the person backs out', async () => {
    const named = ask({ title: 'Rename "token"', label: 'New id', value: 'token' });
    const first = open();
    if (first?.kind !== 'form') throw new Error('Expected a question for text');
    first.answer({ answer: '  coin ' });
    await expect(named).resolves.toBe('coin');

    const left = ask({ title: 'New table', label: 'Name' });
    const second = open();
    if (second?.kind !== 'form') throw new Error('Expected a question for text');
    second.answer(undefined);
    await expect(left).resolves.toBeUndefined();
  });
});

describe('fill', () => {
  it('gives every answer by name, trimmed', async () => {
    const answers = fill({
      title: 'New table',
      fields: [
        { name: 'name', label: 'Name', value: 'table-2' },
        { name: 'setup', label: 'Setup', options: [{ value: '2-player', label: 'Two players' }] },
      ],
    });
    const shown = open();
    if (shown?.kind !== 'form') throw new Error('Expected a form');
    expect(shown.question.fields.map((f) => f.name)).toEqual(['name', 'setup']);
    shown.answer({ name: ' test ', setup: '2-player' });
    await expect(answers).resolves.toEqual({ name: 'test', setup: '2-player' });
  });
});

describe('the answers of a form as it stands', () => {
  const counts: Record<string, string[]> = { farms: ['2', '3', '4'], solo: [] };
  const fields = [
    {
      name: 'setup',
      label: 'Setup',
      value: 'farms',
      options: [
        { value: 'farms', label: 'Farms' },
        { value: 'solo', label: 'Solo' },
      ],
    },
    {
      name: 'players',
      label: 'Players',
      options: (a: Record<string, string>) =>
        (counts[a.setup!] ?? []).map((n) => ({ value: n, label: n })),
    },
  ];

  it('picks a choice that fits the other answers, and leaves out a field with none', () => {
    expect(settled(fields, {})).toEqual({ setup: 'farms', players: '2' });
    expect(settled(fields, { players: '4' })).toEqual({ setup: 'farms', players: '4' });
    expect(settled(fields, { setup: 'solo', players: '4' })).toEqual({ setup: 'solo' });
    expect(settled([{ name: 'name', label: 'Name' }], {})).toEqual({ name: '' });
  });
});

describe('a question asked while another is open', () => {
  it('backs out of the one before', async () => {
    const first = confirm({ title: 'Start over?', action: 'Start over' });
    const second = ask({ title: 'New table', label: 'Name' });
    await expect(first).resolves.toBe(false);
    expect(open()?.question.title).toBe('New table');

    const third = confirm({ title: 'Delete?', action: 'Delete' });
    await expect(second).resolves.toBeUndefined();
    const shown = open();
    if (shown?.kind !== 'confirm') throw new Error('Expected a yes-or-no question');
    shown.answer(false);
    await expect(third).resolves.toBe(false);
  });
});
