// Shows the tour that is running, if any: the card for its step, pointing at the
// part of the page the step is about.
import { useEffect, useState } from 'react';
import { Coachmark } from '../ui/Coachmark';
import type { Box } from './place';
import { anchorShown, closeTour, moveTour, useTour } from './tour';

export function Tour() {
  const running = useTour((s) => s.running);
  // A tour belongs to the page it is shown on: switching to another mode closes it.
  useEffect(() => () => closeTour(false), []);
  const current = running?.steps[running.step];
  const anchor = current?.anchor;
  const target = useAnchorBox(anchor);
  if (!running || !current) return null;
  // Count only the steps that can be shown, so the count ends where the tour does.
  const shown = running.steps.filter(
    (s) => !s.anchor || s.anchor === anchor || anchorShown(s.anchor),
  );
  return (
    <Coachmark
      title={current.title}
      text={current.text}
      step={shown.indexOf(current) + 1}
      of={shown.length}
      target={target}
      onBack={() => moveTour(-1)}
      onNext={() => moveTour(1)}
      onClose={closeTour}
    />
  );
}

/** Where the element named `anchor` is on the page, kept up to date as the page changes. */
function useAnchorBox(anchor: string | undefined): Box | undefined {
  const [box, setBox] = useState<Box>();
  useEffect(() => {
    const element = anchor && document.querySelector(`[data-tour="${anchor}"]`);
    if (!element) {
      setBox(undefined);
      return;
    }
    const measure = () => {
      const { x, y, width, height } = element.getBoundingClientRect();
      setBox({ x, y, width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [anchor]);
  return box;
}
