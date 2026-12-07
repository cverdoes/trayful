// The tour of the designer: the first time the host opens the Components page in a
// page load, until they ask not to see it again. The designer's Help menu shows it again.
import { useEffect } from 'react';
import { offerTour, startTour, stepsFor, type TourStep } from './tour';

const DESIGN_STEPS: TourStep[] = [
  {
    title: 'Welcome to the designer',
    text: "Here you make the game's components: how each one looks, how many are in the box, and the images they use. This short tour shows you around; close it at any step with Esc or the cross.",
  },
  {
    anchor: 'design-tabs',
    title: 'Four pages',
    text: 'Components draws each kind of piece, Tray says how many of each are in the box, Assets holds the images and colours, and Project lists the setups and project files.',
  },
  {
    anchor: 'type-list',
    title: 'Your components',
    text: 'Pick a component to design, or add a new one.',
  },
  {
    anchor: 'design-canvas',
    title: 'Its faces',
    text: 'The front and back, as they will look on the table. Click a part to select it, and change it on the right.',
    touchText:
      'The front and back, as they will look on the table. Tap a part to select it, and change it on the right.',
  },
  {
    anchor: 'inspector',
    title: 'Its properties',
    text: 'Everything about the component and the selected part: its size and shape, what is drawn on it, its text, and where pieces snap.',
  },
  {
    anchor: 'try-it',
    title: 'Saved as you go',
    text: "Changes are saved to the project's files a moment after you make them. Try the component on the table here, and come back with the switch at the top or M.",
    touchText:
      "Changes are saved to the project's files a moment after you make them. Try the component on the table here, and come back with the switch at the top.",
  },
  {
    anchor: 'design-help',
    title: 'Help',
    text: 'Open the guide to designing components, or take this tour again.',
  },
];

/** The designer's steps; only the host designs, so there are no host-only steps here. */
function designSteps(): TourStep[] {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return stepsFor(DESIGN_STEPS, { host: true, touch });
}

/** Shows the tour of the designer from its start. */
export function takeDesignTour(): void {
  startTour('design', designSteps());
}

/** How long a component is on screen before the tour starts, so the page has settled. */
const SETTLE_MS = 400;

/** Starts the tour by itself once a component is open, unless it was put away. */
export function useDesignTour(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => offerTour('design', designSteps()), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready]);
}
