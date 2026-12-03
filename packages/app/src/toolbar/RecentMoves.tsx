// The button beside undo and redo that opens the last few moves made at the table, so a
// player who looked away can catch up on what the activity line said meanwhile.
import { useRef, useState } from 'react';
import type { RecentMove } from '../recent';
import { useStore } from '../store';
import { Icon } from '../ui/Icon';

/** The time of day a move was made, in hours and minutes. */
function timeOf(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function RecentMoves() {
  const recent = useStore((s) => s.recent);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      className="ui-menu recent-moves"
      // The focus leaving the list, by Tab or a click elsewhere, closes it.
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="ui-icon-button"
        aria-label="Recent moves"
        aria-expanded={open}
        title="Recent moves"
        onClick={() => setOpen(!open)}
      >
        <Icon name="history" size={20} />
      </button>
      {open && <MoveList recent={recent} />}
    </div>
  );
}

function MoveList({ recent }: Readonly<{ recent: readonly RecentMove[] }>) {
  return (
    // Focusable, so a click in the list keeps the focus inside it and it stays open.
    <section
      className="ui-menu-list ui-menu-end recent-moves-list"
      aria-label="Recent moves"
      tabIndex={-1}
    >
      <h2>Recent moves</h2>
      {recent.length === 0 ? (
        <p className="muted">Nothing has happened at this table since you came.</p>
      ) : (
        <ol>
          {recent.map((move) => (
            <li key={`${move.at}-${move.name}-${move.text}`}>
              <strong>{move.mine ? 'You' : move.name}</strong> {move.text}
              <time dateTime={new Date(move.at).toISOString()}>{timeOf(move.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
