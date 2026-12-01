// A quiet offer to the host to set the table up again for the players who sat down,
// when that is a different count from the one it was set up for. Offered only while
// nothing but sitting down has happened, so taking it loses nothing of a game.
import { useState } from 'react';
import { useStore } from '../store';
import { Button, IconButton } from '../ui/Button';
import { countForSeated, playersText } from './playerCount';
import { setUpForSeated } from './toolbarItems';

/** For the host, on a table untouched since its setup: set it up for the players seated. */
export function SeatedNudge() {
  const host = useStore((s) => s.me?.host ?? false);
  const untouched = useStore((s) => s.untouched);
  const seated = useStore((s) => s.view && s.table && countForSeated(s.view, s.table));
  const [dismissed, setDismissed] = useState<number>();
  if (!host || !untouched || seated === undefined || seated === dismissed) return null;
  return (
    <span className="toolbar-nudge" role="status">
      <Button
        icon="restart"
        title="Set the table up again for the players sitting at it, who keep their seats. You can undo this."
        onClick={() => void setUpForSeated(seated, false)}
      >
        {`Set up for ${playersText(seated)}?`}
      </Button>
      <IconButton icon="x" label="Not now" onClick={() => setDismissed(seated)} />
    </span>
  );
}
