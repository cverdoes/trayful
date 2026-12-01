// A quiet offer to the host to record a playtest, once a second person comes to the
// table. It sits in the toolbar, out of the way of the table, and nothing is recorded
// until the host says so.
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { Button, IconButton } from '../ui/Button';
import { startRecording } from './PlaytestChip';

/** Whether two or more people have the table open, besides any agents. */
function crowded(players: readonly { kind: string; online: boolean }[]): boolean {
  return players.filter((p) => p.kind === 'person' && p.online).length >= 2;
}

/**
 * For the host: once others are at the table and nothing is being recorded, offers to
 * start a playtest. Offered once while the table is open: not after the host says no,
 * nor after a playtest at this table.
 */
export function PlaytestNudge() {
  const host = useStore((s) => s.me?.host ?? false);
  const recording = useStore((s) => !!s.playtest);
  const crowd = useStore((s) => crowded(s.players));
  const view = useStore((s) => s.view);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (recording) setDone(true);
  }, [recording]);
  if (!host || !view || recording || done || !crowd) return null;
  return (
    <span className="playtest-nudge" role="status">
      <Button
        icon="record"
        title="Others have joined: record this game, to look back at later. Everyone at the table sees that it is recorded."
        onClick={() => startRecording({ project: view.project, table: view.table })}
      >
        Record playtest?
      </Button>
      <IconButton icon="x" label="Not now" onClick={() => setDone(true)} />
    </span>
  );
}
