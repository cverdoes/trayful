// The sign in the toolbar that a playtest is being recorded at this table, so everyone
// there knows; the host ends it from here.
import { openPlaytests } from '../modes';
import { useStore } from '../store';
import { Menu } from '../ui/Menu';
import { endPlaytest, startPlaytest } from './api';

/** The time of day a playtest started, as this browser writes times. */
function clockTime(at: string): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** A red dot and "Recording" while a playtest runs: a menu for the host, a label for anyone else. */
export function PlaytestChip() {
  const playtest = useStore((s) => s.playtest);
  const host = useStore((s) => s.me?.host ?? false);
  const view = useStore((s) => s.view);
  if (!playtest) return null;
  const since = `Recording a playtest since ${clockTime(playtest.started)}`;
  if (!host || !view) {
    return (
      <span className="playtest-chip playtest-chip-label" title={since} role="status">
        Recording
      </span>
    );
  }
  const at = { project: view.project, table: view.table };
  return (
    <span className="playtest-chip" title={since}>
      <Menu
        label={since}
        button={{ kind: 'secondary', text: 'Recording' }}
        align="start"
        items={[
          {
            label: 'End playtest',
            icon: 'stop',
            description: 'Stop recording, and keep what happened',
            onSelect: () => void run(() => endPlaytest(at)),
          },
          {
            label: 'Open Playtests',
            icon: 'clipboard',
            description: 'What happened so far, in words',
            onSelect: openPlaytests,
          },
        ]}
      />
    </span>
  );
}

/** Starts recording a playtest at a table, showing why when it cannot. */
export function startRecording(at: { project: string; table: string }): void {
  void run(() => startPlaytest(at));
}

/** Runs a request, showing its refusal the way the table shows the server's errors. */
async function run(request: () => Promise<void>): Promise<void> {
  try {
    await request();
  } catch (err) {
    useStore.setState({
      error: { message: err instanceof Error ? err.message : String(err), at: Date.now() },
    });
  }
}
