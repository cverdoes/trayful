import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrayData } from '../../../src/design/tray/tray';
import { RouteError } from '../../../src/http';
import { EditJoiner, TraySaver, type TrayStatus } from '../../../src/design/tray/useTray';

const tray = (count: number): TrayData => ({ entries: [{ count }], tables: {} });

function setup(save: (tray: TrayData) => Promise<unknown> = () => Promise.resolve()) {
  const reports: [TrayStatus, string?][] = [];
  const saved: TrayData[] = [];
  const saver = new TraySaver(
    (next) => {
      saved.push(next);
      return save(next);
    },
    (status, message) => reports.push(message === undefined ? [status] : [status, message]),
    100,
  );
  return { saver, reports, saved };
}

describe('TraySaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves once, a moment after the last edit', async () => {
    const { saver, reports, saved } = setup();
    saver.edit(tray(1));
    saver.edit(tray(2));
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(saved).toEqual([tray(2)]);
    expect(reports.map(([status]) => status)).toEqual(['unsaved', 'unsaved', 'saving', 'saved']);
  });

  it('reports the setups that refused a save', async () => {
    const setups = [{ id: 'start', name: 'Start' }];
    const reported: unknown[] = [];
    const saver = new TraySaver(
      () => Promise.reject(new RouteError('The setup "Start" uses it', { setups })),
      (status, message, blocking) => reported.push([status, message, blocking]),
      100,
    );
    saver.edit(tray(0));
    await vi.advanceTimersByTimeAsync(100);
    expect(reported.at(-1)).toEqual(['failed', 'The setup "Start" uses it', setups]);
  });

  it('leaves the status to a newer edit when a save ends after it', async () => {
    const finishers: (() => void)[] = [];
    const { saver, reports } = setup(
      () =>
        new Promise<void>((resolve) => {
          finishers.push(resolve);
        }),
    );
    saver.edit(tray(1));
    await vi.advanceTimersByTimeAsync(100);
    saver.edit(tray(2));
    finishers.forEach((finish) => finish());
    await vi.advanceTimersByTimeAsync(0);
    expect(reports.at(-1)).toEqual(['unsaved']);
  });

  it('reports what went wrong when a save fails', async () => {
    const { saver, reports } = setup(() => Promise.reject(new Error('disk full')));
    saver.edit(tray(1));
    await vi.advanceTimersByTimeAsync(100);
    expect(reports.at(-1)).toEqual(['failed', 'disk full']);
  });

  it('tells whether a change failed saving what was waiting, or in itself', async () => {
    const failing = setup(() => Promise.reject(new Error('disk full')));
    failing.saver.edit(tray(1));
    await expect(failing.saver.then(() => Promise.resolve(1))).rejects.toThrow('disk full');
    expect(failing.saver.waitingFailed).toBe(true);
    const { saver } = setup();
    saver.edit(tray(1));
    await expect(saver.then(() => Promise.reject(new Error('no sheet')))).rejects.toThrow(
      'no sheet',
    );
    expect(saver.waitingFailed).toBe(false);
  });

  it('saves the waiting edit at once when flushed, and only once', async () => {
    const { saver, saved } = setup();
    saver.edit(tray(3));
    await saver.flush();
    await vi.advanceTimersByTimeAsync(200);
    await saver.flush();
    expect(saved).toEqual([tray(3)]);
  });

  it('saves what is waiting before running a change of its own', async () => {
    const order: string[] = [];
    const { saver, reports } = setup(() => {
      order.push('save');
      return Promise.resolve();
    });
    saver.edit(tray(4));
    const result = await saver.then(() => {
      order.push('change');
      return Promise.resolve('done');
    });
    expect(result).toBe('done');
    expect(order).toEqual(['save', 'change']);
    expect(reports.at(-1)).toEqual(['saving']);
  });
});

describe('EditJoiner', () => {
  const cell = {};
  const header = {};

  it('joins typing in one field into one step', () => {
    const joiner = new EditJoiner();
    expect(joiner.joins(cell, 1000)).toBe(false);
    expect(joiner.joins(cell, 1300)).toBe(true);
    expect(joiner.joins(cell, 1600)).toBe(true);
  });

  it('starts a new step after a pause in the typing', () => {
    const joiner = new EditJoiner();
    joiner.joins(cell, 1000);
    expect(joiner.joins(cell, 1800)).toBe(false);
  });

  it('makes an edit in another field a step of its own, however soon it comes', () => {
    const joiner = new EditJoiner();
    joiner.joins(cell, 1000);
    expect(joiner.joins(header, 1100)).toBe(false);
  });

  it('never joins edits that are not typed', () => {
    const joiner = new EditJoiner();
    joiner.joins(undefined, 1000);
    expect(joiner.joins(undefined, 1100)).toBe(false);
  });

  it('starts a new step after a reset', () => {
    const joiner = new EditJoiner();
    joiner.joins(cell, 1000);
    joiner.reset();
    expect(joiner.joins(cell, 1100)).toBe(false);
  });
});
