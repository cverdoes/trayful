// The guided tours: a few steps, each a card that points at one part of the page.
// A tour starts by itself the first time its part of the app is shown in a page
// load, until the person ticks "Don't show this again" or reaches the end. Each
// browser remembers that, like the soft grid; nothing is kept on the server.
import { useEffect } from 'react';
import { create } from 'zustand';

/** One card of a tour. */
export interface TourStep {
  /** The `data-tour` name of what the step points at; none for a step about the whole page. */
  anchor?: string;
  title: string;
  text: string;
  /** What the step says instead on a touch screen. */
  touchText?: string;
  /** Shown to the host only, as it is about what only the host can do. */
  hostOnly?: boolean;
}

/** Who is looking: whether they are the host, and whether they use a touch screen. */
export interface Viewer {
  host: boolean;
  touch: boolean;
}

/** The tour being shown, and which of its steps. */
interface Running {
  name: string;
  steps: TourStep[];
  step: number;
}

export const useTour = create<{ running?: Running }>(() => ({}));

const PREFIX = 'trayful.tour.';

/** The tours offered in this page load already: each starts by itself once at most. */
const offered = new Set<string>();

/** The steps a viewer sees, with their own words: the host's steps for the host only. */
export function stepsFor(steps: readonly TourStep[], viewer: Viewer): TourStep[] {
  return steps
    .filter((step) => viewer.host || !step.hostOnly)
    .map((step) => (viewer.touch && step.touchText ? { ...step, text: step.touchText } : step));
}

/**
 * The step to show after `from` going `by` steps (1 or -1): the next one whose part of
 * the page is there, as one that is not shown (no hand, a narrow window) is skipped.
 * Undefined past either end.
 */
export function stepAfter(
  steps: readonly TourStep[],
  from: number,
  by: 1 | -1,
  shown: (anchor: string) => boolean,
): number | undefined {
  for (let i = from + by; i >= 0 && i < steps.length; i += by) {
    const step = steps[i];
    if (step && (!step.anchor || shown(step.anchor))) return i;
  }
  return undefined;
}

/** Whether this browser was asked not to show the tour again. */
export function tourHidden(name: string): boolean {
  try {
    return localStorage.getItem(PREFIX + name) === 'hidden';
  } catch {
    // Storage can be switched off; then the tour shows, and can be closed.
    return false;
  }
}

/** Remembers in this browser not to start the tour by itself again. */
export function hideTour(name: string): void {
  try {
    localStorage.setItem(PREFIX + name, 'hidden');
  } catch {
    // Not remembered, then; it shows again on the next visit.
  }
}

/** Whether the part of the page a step points at is there to be seen. */
export function anchorShown(anchor: string): boolean {
  const element = document.querySelector(`[data-tour="${anchor}"]`);
  if (!element) return false;
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

/** Starts a tour at its first step that can be shown. */
export function startTour(name: string, steps: readonly TourStep[]): void {
  offered.add(name);
  const first = stepAfter(steps, -1, 1, anchorShown);
  if (first === undefined) return;
  useTour.setState({ running: { name, steps: [...steps], step: first } });
}

/** Starts a tour by itself: once a page load, unless asked not to, and not over another. */
export function offerTour(name: string, steps: readonly TourStep[]): void {
  if (offered.has(name) || tourHidden(name) || useTour.getState().running) return;
  startTour(name, steps);
}

/** Goes one step on or back; past the last step the tour is done, and not offered again. */
export function moveTour(by: 1 | -1): void {
  const { running } = useTour.getState();
  if (!running) return;
  const step = stepAfter(running.steps, running.step, by, anchorShown);
  if (step !== undefined) useTour.setState({ running: { ...running, step } });
  else if (by === 1) closeTour(true);
}

/** Closes the tour; with `hide`, it does not start by itself again in this browser. */
export function closeTour(hide: boolean): void {
  const { running } = useTour.getState();
  if (!running) return;
  if (hide) hideTour(running.name);
  useTour.setState({ running: undefined });
}

/** Whether the person uses a touch screen, so the steps say tap rather than click. */
export function onTouchScreen(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** How long the page is ready before a tour starts by itself: the hand and players come in first. */
const SETTLE_MS = 400;

/** Offers the tour a moment after `ready` turns true, with the steps `steps` gives then. */
export function useOfferTour(name: string, ready: boolean, steps: () => TourStep[]): void {
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => offerTour(name, steps()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [name, ready, steps]);
}
