import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeTour,
  hideTour,
  moveTour,
  offerTour,
  stepAfter,
  stepsFor,
  tourHidden,
  useTour,
  type TourStep,
} from '../../src/tour/tour';

const STEPS: TourStep[] = [
  { title: 'Welcome', text: 'Hello' },
  { title: 'Switch', text: 'Design or play', hostOnly: true },
  { title: 'Table', text: 'Drag with the mouse', touchText: 'Drag with a finger' },
];

/** A browser's storage, for the length of a test. */
function stubStorage(): Map<string, string> {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  return stored;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useTour.setState({ running: undefined });
});

describe('stepsFor', () => {
  it('shows the host every step', () => {
    expect(stepsFor(STEPS, { host: true, touch: false })).toHaveLength(3);
  });

  it("leaves the host's steps out for a player", () => {
    const titles = stepsFor(STEPS, { host: false, touch: false }).map((s) => s.title);
    expect(titles).toEqual(['Welcome', 'Table']);
  });

  it('uses the touch words on a touch screen', () => {
    expect(stepsFor(STEPS, { host: true, touch: true })[2]?.text).toBe('Drag with a finger');
  });
});

describe('stepAfter', () => {
  const steps: TourStep[] = [
    { title: 'a', text: '' },
    { title: 'b', text: '', anchor: 'hand' },
    { title: 'c', text: '', anchor: 'help' },
  ];
  const shown = (anchor: string) => anchor !== 'hand';

  it('skips a step whose part of the page is not there', () => {
    expect(stepAfter(steps, 0, 1, shown)).toBe(2);
    expect(stepAfter(steps, 2, -1, shown)).toBe(0);
  });

  it('has nothing past either end', () => {
    expect(stepAfter(steps, 2, 1, shown)).toBeUndefined();
    expect(stepAfter(steps, 0, -1, shown)).toBeUndefined();
  });
});

describe('remembering', () => {
  it('shows the tour while storage is switched off', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('off');
      },
      setItem: () => {
        throw new Error('off');
      },
    });
    expect(() => hideTour('table')).not.toThrow();
    expect(tourHidden('table')).toBe(false);
  });

  it('remembers not to show a tour, each tour on its own', () => {
    stubStorage();
    hideTour('table');
    expect(tourHidden('table')).toBe(true);
    expect(tourHidden('design')).toBe(false);
  });
});

describe('offering a tour', () => {
  const steps: TourStep[] = [
    { title: 'a', text: '' },
    { title: 'b', text: '' },
  ];

  it('starts once a page load', () => {
    stubStorage();
    offerTour('once', steps);
    expect(useTour.getState().running?.name).toBe('once');
    closeTour(false);
    offerTour('once', steps);
    expect(useTour.getState().running).toBeUndefined();
  });

  it('does not start when asked not to show it', () => {
    stubStorage();
    hideTour('hidden');
    offerTour('hidden', steps);
    expect(useTour.getState().running).toBeUndefined();
  });

  it('closing with the box ticked keeps it from starting again', () => {
    const stored = stubStorage();
    offerTour('ticked', steps);
    closeTour(true);
    expect(stored.get('trayful.tour.ticked')).toBe('hidden');
  });

  it('closing without it starts it again on the next visit', () => {
    const stored = stubStorage();
    offerTour('unticked', steps);
    closeTour(false);
    expect(stored.size).toBe(0);
  });

  it('going past the last step finishes it for good', () => {
    const stored = stubStorage();
    offerTour('finished', steps);
    moveTour(1);
    expect(useTour.getState().running?.step).toBe(1);
    moveTour(1);
    expect(useTour.getState().running).toBeUndefined();
    expect(stored.get('trayful.tour.finished')).toBe('hidden');
  });

  it('does not start over another tour', () => {
    stubStorage();
    offerTour('first', steps);
    offerTour('second', steps);
    expect(useTour.getState().running?.name).toBe('first');
  });
});
