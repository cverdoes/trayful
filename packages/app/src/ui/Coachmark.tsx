// A card that points at one part of the page and says what it is for, one step of a
// tour. It does not hold the page: what it points at can be tried while it is open.
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { placeCard, ringAround, type Box, type Placement } from '../tour/place';
import { Button, IconButton } from './Button';

export interface CoachmarkProps {
  title: string;
  text: string;
  /** Which step this is, from 1, and how many there are. */
  step: number;
  of: number;
  /** What the step points at, on the page; none for a step about the whole page. */
  target?: Box;
  onBack: () => void;
  onNext: () => void;
  /** Closes the tour; `hide` when "Don't show this again" is ticked. */
  onClose: (hide: boolean) => void;
}

/**
 * The card, beside what it points at, with a ring around that. Next starts with the
 * focus, and the focus goes back where it was when the card closes. Escape closes,
 * the arrow keys go back and on, and no key typed here reaches the table.
 */
export function Coachmark({
  title,
  text,
  step,
  of,
  target,
  onBack,
  onNext,
  onClose,
}: Readonly<CoachmarkProps>) {
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [hide, setHide] = useState(false);
  const id = useId();
  const close = () => onClose(hide);
  const placement = usePlacement(card, target, `${title}\n${text}`);
  useFocusWhileOpen(next);
  useEscape(close);
  const last = step === of;
  const ring = target && ringAround(target);
  return (
    <>
      {ring && (
        <div
          className="ui-coach-ring"
          aria-hidden="true"
          style={{ left: ring.x, top: ring.y, width: ring.width, height: ring.height }}
        />
      )}
      <div
        ref={card}
        className={`ui-coach ui-coach-${placement.kind}`}
        style={placement.kind === 'sheet' ? undefined : { left: placement.x, top: placement.y }}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        onKeyDown={(e) => {
          // Keys typed here are not shortcuts of the table behind.
          e.stopPropagation();
          if (e.target instanceof HTMLInputElement) return;
          if (e.key === 'ArrowRight') onNext();
          else if (e.key === 'ArrowLeft') onBack();
        }}
      >
        <header className="ui-coach-header">
          <h2 id={`${id}-title`}>{title}</h2>
          <IconButton icon="x" label="Close the tour" onClick={close} />
        </header>
        <p id={`${id}-text`}>{text}</p>
        <footer className="ui-coach-footer">
          <label className="ui-coach-hide">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            Don&apos;t show this again
          </label>
          <span className="ui-coach-count" aria-live="polite">
            {step} of {of}
          </span>
          <Button variant="quiet" disabled={step === 1} onClick={onBack}>
            Back
          </Button>
          <button ref={next} type="button" className="ui-button ui-button-primary" onClick={onNext}>
            {last ? 'Done' : 'Next'}
          </button>
        </footer>
      </div>
    </>
  );
}

/**
 * Where the card goes beside `target`, measured again when the step's words, what it
 * points at or the window change.
 */
function usePlacement(
  card: RefObject<HTMLElement | null>,
  target: Box | undefined,
  words: string,
): Placement {
  const [placement, setPlacement] = useState<Placement>({ kind: 'centre', x: 0, y: 0 });
  const [resizes, setResizes] = useState(0);
  useEffect(() => {
    const resized = () => setResizes((n) => n + 1);
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  useLayoutEffect(() => {
    const box = card.current;
    if (!box) return;
    setPlacement(
      placeCard(
        target,
        { width: box.offsetWidth, height: box.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [card, target, words, resizes]);
  return placement;
}

/** Moves the focus to `first` while the card is open, and back where it was after. */
function useFocusWhileOpen(first: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const before = document.activeElement;
    first.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [first]);
}

/** Escape closes the card wherever the focus is, before the table hears it. */
function useEscape(close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A dialog over the page has its own Escape.
      if (document.querySelector('dialog[open]')) return;
      e.stopImmediatePropagation();
      latest.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
