import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlaytestSummary } from '../../src/playtests/api';
import { askToEnd, summaryLines } from '../../src/playtests/endPlaytest';
import { useDialogs } from '../../src/ui/dialogs';

const playtest = { id: 'p1', started: '2026-12-10T13:00:00.000Z', notes: 1 };

describe('summaryLines', () => {
  it('gives the length and the notes before the log is read', () => {
    expect(summaryLines(playtest, undefined, '2026-12-10T13:12:00.000Z')).toEqual([
      'Ran for 12 min',
      '1 note',
    ]);
  });

  it('adds the players, the moves and the turns once it is', () => {
    const summary = {
      players: ['Ann', 'Bo'],
      changes: 42,
      turns: {
        rounds: 3,
        players: [
          { name: 'Ann', turns: 3, averageSeconds: 30 },
          { name: 'Bo', turns: 2, averageSeconds: 40 },
        ],
      },
    } as unknown as PlaytestSummary;
    expect(summaryLines({ ...playtest, notes: 0 }, summary, '2026-12-10T13:00:20.000Z')).toEqual([
      'Ran for under a minute',
      'Played by Ann, Bo',
      '42 moves',
      '0 notes',
      '3 rounds, 5 turns',
    ]);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useDialogs.setState({ open: undefined });
});

/** Picks a way on in the dialog open now. */
async function pick(value: string | undefined): Promise<void> {
  await vi.waitFor(() => expect(useDialogs.getState().open).toBeDefined());
  const open = useDialogs.getState().open!;
  if (open.kind !== 'choice') throw new Error('Expected a choice');
  open.answer(value);
}

describe('askToEnd', () => {
  it("sums up the log and gives the host's choice", async () => {
    const log = { players: ['Ann'], changes: 2, notes: 0 };
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(log))));
    const choice = askToEnd('harvest-moon', playtest);
    await pick('discard');
    await expect(choice).resolves.toBe('discard');
  });

  it('still asks when the log cannot be read, and closing goes on recording', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('{}', { status: 500 })));
    const choice = askToEnd('harvest-moon', playtest);
    await vi.waitFor(() => expect(useDialogs.getState().open).toBeDefined());
    const open = useDialogs.getState().open!;
    if (open.kind !== 'choice') throw new Error('Expected a choice');
    expect(open.question.facts).toHaveLength(2);
    expect(open.question.facts?.[1]).toBe('1 note');
    open.answer(undefined);
    await expect(choice).resolves.toBe('resume');
  });
});
