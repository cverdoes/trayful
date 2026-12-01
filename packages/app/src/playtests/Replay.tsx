// Stepping through a finished playtest: the table at the step picked in the timeline,
// with buttons and arrow keys to go back and forth. Nothing here touches the real table.
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { IconButton } from '../ui/Button';
import { fetchReplay, type ReplayFrame } from './api';
import { ReplayBoard } from './ReplayBoard';

/** The keys that step a replay, and where each one goes from `step` of `steps`. */
const KEYS: Record<string, (step: number, steps: number) => number> = {
  ArrowLeft: (step) => step - 1,
  ArrowRight: (step) => step + 1,
  Home: () => 0,
  End: (_, steps) => steps,
};

/** The table at `step` of a playtest with `steps` changes, and the controls to move through it. */
export function Replay({
  project,
  id,
  step,
  steps,
  onStep,
}: Readonly<{
  project: string;
  id: string;
  step: number;
  steps: number;
  onStep: (step: number) => void;
}>) {
  const frame = useFrame(project, id, step);
  const assets = useStore((s) => s.view?.assets);
  const go = (to: number) => onStep(Math.min(Math.max(to, 0), steps));
  useStepKeys(step, steps, go);
  return (
    <section className="playtest-replay-board" aria-label="Replay">
      <div className="replay-controls">
        <IconButton icon="first" label="Start" disabled={step === 0} onClick={() => go(0)} />
        <IconButton icon="left" label="Back" disabled={step === 0} onClick={() => go(step - 1)} />
        <span className="replay-step" aria-live="polite">
          {step === 0 ? 'As it started' : `Step ${step} of ${steps}`}
        </span>
        <IconButton
          icon="right"
          label="Forward"
          disabled={step === steps}
          onClick={() => go(step + 1)}
        />
        <IconButton icon="last" label="End" disabled={step === steps} onClick={() => go(steps)} />
      </div>
      {frame && 'error' in frame && (
        <p className="error" role="alert">
          {frame.error}
        </p>
      )}
      {frame && 'state' in frame && assets && <ReplayBoard frame={frame} assets={assets} />}
    </section>
  );
}

/** The frame at a step, keeping the one before on screen until it arrives. */
function useFrame(project: string, id: string, step: number) {
  const [frame, setFrame] = useState<ReplayFrame | { error: string }>();
  useEffect(() => {
    let current = true;
    fetchReplay(project, id, step).then(
      (found) => current && setFrame(found),
      (err: unknown) => current && setFrame({ error: String(err) }),
    );
    return () => {
      current = false;
    };
  }, [project, id, step]);
  return frame;
}

/** Arrow keys step back and forth, Home and End jump, unless someone is typing. */
function useStepKeys(step: number, steps: number, go: (step: number) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const to = KEYS[e.key];
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea');
      if (!to || typing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      go(to(step, steps));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, steps, go]);
}
