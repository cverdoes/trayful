// The tour of the table: the first time someone comes to a table in a page load,
// until they ask not to see it again. It can be taken again from Help or More.
import { useEffect } from 'react';
import { useStore } from '../store';
import { offerTour, startTour, stepsFor, type TourStep } from './tour';

const TABLE_STEPS: TourStep[] = [
  {
    title: 'Welcome to the table',
    text: 'This is where the game is played. This short tour shows you around; close it at any step with Esc or the cross.',
  },
  {
    anchor: 'mode-switch',
    title: 'Design, play and playtests',
    text: 'Switch between designing the components and playing with them, or look back at recorded playtests. M switches too.',
    touchText:
      'Switch between designing the components and playing with them, or look back at recorded playtests.',
    hostOnly: true,
  },
  {
    anchor: 'table-menu',
    title: 'Tables and projects',
    text: 'A project can have several tables. Switch between them, start a new one, or open another project here.',
    hostOnly: true,
  },
  {
    title: 'Play with the pieces',
    text: 'Drag a piece to move it, and double-click to flip a card or roll a die. Drag the empty table to pan, and use the wheel to zoom.',
    touchText:
      'Drag a piece to move it, and tap twice to flip a card or roll a die. Drag the empty table to pan, pinch to zoom, and press and hold to point.',
  },
  {
    anchor: 'selection',
    title: 'What you can do with a piece',
    text: 'Click a piece to select it, and what you can do with it shows here. Point at a button to see its key.',
    touchText: 'Tap a piece to select it, and what you can do with it shows here.',
  },
  {
    anchor: 'hand',
    title: 'Your hand',
    text: 'Drag cards onto your hand to keep them hidden from the other players, and drag them out again to play them.',
  },
  {
    anchor: 'players',
    title: 'Who is here',
    text: 'Everyone at the table shows here. The host invites more players from the More menu.',
  },
  {
    anchor: 'history',
    title: 'Undo and recent moves',
    text: 'Undo or redo your own last move, and see the latest moves made at the table.',
  },
  {
    anchor: 'help',
    title: 'Help and more',
    text: 'The question mark lists every mouse action and key. More holds the less frequent actions, and Take the tour, to see this tour again.',
    touchText:
      'The question mark lists what you can do on the table. More holds the less frequent actions, and Take the tour, to see this tour again.',
  },
];

/** The table's steps for whoever is looking. */
function tableSteps(): TourStep[] {
  const host = useStore.getState().me?.host ?? false;
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return stepsFor(TABLE_STEPS, { host, touch });
}

/** Shows the tour of the table from its start. */
export function takeTableTour(): void {
  startTour('table', tableSteps());
}

/** How long the table is on screen before the tour starts: the hand and players come in first. */
const SETTLE_MS = 400;

/** Starts the tour by itself once the table is on screen, unless it was put away. */
export function useTableTour(): void {
  const ready = useStore((s) => s.table !== undefined && s.me !== undefined);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => offerTour('table', tableSteps()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready]);
}
