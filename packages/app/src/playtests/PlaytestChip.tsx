// The sign in the toolbar that a playtest is being recorded at this table, so everyone
// there knows; the host ends it from here.
import { openPlaytests } from '../modes';
import { useStore } from '../store';
import { startTurns } from '../turns/turns';
import { Button, IconButton } from '../ui/Button';
import { confirm } from '../ui/dialogs';
import { Menu } from '../ui/Menu';
import { discardPlaytest, endPlaytest, startPlaytest } from './api';
import { addNote } from './notes';

/** The time of day a playtest started, as this browser writes times. */
function clockTime(at: string): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * A red dot and "Recording" while a playtest runs, and a button to add a note. For the
 * host, the label is a menu, and counts everyone's notes.
 */
export function PlaytestChip() {
  const playtest = useStore((s) => s.playtest);
  const host = useStore((s) => s.me?.host ?? false);
  const view = useStore((s) => s.view);
  if (!playtest) return null;
  const since = `Recording a playtest since ${clockTime(playtest.started)}`;
  const notes = playtest.notes === 1 ? '1 note' : `${playtest.notes} notes`;
  if (!host || !view) {
    return (
      <>
        <span className="playtest-chip playtest-chip-label" title={since} role="status">
          Recording
        </span>
        <NoteButton />
        <TakeTurns />
      </>
    );
  }
  const at = { project: view.project, table: view.table };
  return (
    <>
      <span className="playtest-chip" title={since}>
        <Menu
          label={playtest.notes ? `${since}, ${notes}` : since}
          button={{
            kind: 'secondary',
            text: playtest.notes ? `Recording · ${notes}` : 'Recording',
          }}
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
            {
              label: 'Discard recording…',
              icon: 'trash',
              danger: true,
              separated: true,
              description: 'Stop recording and throw the log away',
              onSelect: () => void discard(at),
            },
          ]}
        />
      </span>
      <NoteButton />
      <TakeTurns />
    </>
  );
}

/** Opens the note box; N does the same. Only someone who joined the table can write one. */
function NoteButton() {
  const joined = useStore((s) => !!s.me?.player);
  if (!joined) return null;
  return (
    <IconButton
      icon="note"
      label="Add a note to the playtest"
      title="Add a note to the playtest (N)"
      onClick={() => void addNote()}
    />
  );
}

/**
 * While a playtest records and nobody keeps turns yet: a button for anyone at the table
 * to start taking turns. Outside a playtest the table stays freeform.
 */
function TakeTurns() {
  const table = useStore((s) => s.table);
  const players = useStore((s) => s.players);
  const command = useStore((s) => s.command);
  if (!table || table.turn) return null;
  return (
    <Button
      variant="quiet"
      icon="right"
      title="Show whose turn it is and the round, until the playtest ends. Only a reminder: anyone can still move at any time"
      onClick={() => command(startTurns(table, players))}
    >
      Take turns
    </Button>
  );
}

/** Asks, then stops the playtest at a table and throws its log away. */
async function discard(at: { project: string; table: string }): Promise<void> {
  const yes = await confirm({
    title: 'Discard this recording?',
    text: 'Recording stops and its log is deleted; nobody is asked the questions at the end. The table stays as it is. This cannot be undone.',
    action: 'Discard',
    danger: true,
  });
  if (yes) await run(() => discardPlaytest(at));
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
