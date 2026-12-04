// The Playtests page: every game recorded at a project's tables, beside designing the
// components and playing with them.
import { useEffect, useState } from 'react';
import { ModeTitle } from '../ModeTitle';
import { openPlay } from '../modes';
import { route, showPlaytest } from '../route';
import { useStore } from '../store';
import { Button, IconButton } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';
import { fetchPlaytests, type PlaytestSummary } from './api';
import { duration, versionOf, when } from './format';
import { removePlaytest } from './remove';
import { startRecording } from './PlaytestChip';
import { PlaytestView } from './PlaytestView';

/** The list of playtests, or the one the address names. Only the host sees them. */
export function PlaytestsPage() {
  const view = useStore((s) => s.view);
  const host = useStore((s) => s.me?.host);
  const { playtest } = route();
  if (!view) return <div className="loading">Loading…</div>;
  if (!host) return <div className="loading">Only the host can look back at playtests.</div>;
  return (
    <div className="playtests">
      <header className="toolbar">
        <ModeTitle mode="playtests" />
      </header>
      <main className="playtests-page">
        {playtest ? (
          <PlaytestView project={view.project} id={playtest} />
        ) : (
          <PlaytestList project={view.project} table={view.table} />
        )}
      </main>
    </div>
  );
}

type Listing = { playtests: PlaytestSummary[]; unreadable?: string[] } | { error: string };

/** Every playtest of the project, newest first, and a way to start one at this table. */
function PlaytestList({ project, table }: Readonly<{ project: string; table: string }>) {
  const [listing, reload] = useListing(project);
  const recording = useStore((s) => !!s.playtest);
  const start = () => {
    startRecording({ project, table });
    openPlay();
  };
  const startButton = !recording && (
    <Button variant="primary" icon="record" onClick={start}>
      Start a playtest at {table}
    </Button>
  );
  const header = (
    <PageHeader
      title="Playtests"
      subtitle="Every game recorded at this project's tables: who played, what happened, and which version of the components."
    >
      {listing && 'playtests' in listing && listing.playtests.length > 0 && startButton}
    </PageHeader>
  );
  if (!listing) return header;
  if ('error' in listing) {
    return (
      <>
        {header}
        <p className="error" role="alert">
          {listing.error}
        </p>
      </>
    );
  }
  return (
    <>
      {header}
      {listing.playtests.length === 0 ? (
        <EmptyState icon="clipboard" title="No playtests yet" action={startButton || undefined}>
          Start one here or from the table's More menu. Every move is recorded until you end it.
        </EmptyState>
      ) : (
        <PlaytestTable
          playtests={[...listing.playtests].reverse()}
          onDelete={(p) => void removePlaytest(project, p).then((gone) => gone && reload())}
        />
      )}
      {listing.unreadable && (
        <p className="muted">Some logs could not be read: {listing.unreadable.join(', ')}.</p>
      )}
    </>
  );
}

/** The project's playtests, fetched again whenever one starts or ends, or on `reload`. */
function useListing(project: string): [Listing | undefined, () => void] {
  const [listing, setListing] = useState<Listing>();
  const [asked, setAsked] = useState(0);
  const running = useStore((s) => s.playtest?.id);
  useEffect(() => {
    let current = true;
    fetchPlaytests(project).then(
      (found) => current && setListing(found),
      (err: unknown) => current && setListing({ error: String(err) }),
    );
    return () => {
      current = false;
    };
  }, [project, running, asked]);
  return [listing, () => setAsked((n) => n + 1)];
}

function PlaytestTable({
  playtests,
  onDelete,
}: Readonly<{ playtests: PlaytestSummary[]; onDelete: (playtest: PlaytestSummary) => void }>) {
  return (
    <table className="playtest-table">
      <thead>
        <tr>
          <th scope="col">Started</th>
          <th scope="col">Table</th>
          <th scope="col">Players</th>
          <th scope="col">Length</th>
          <th scope="col">Changes</th>
          <th scope="col">Notes</th>
          <th scope="col">Rating</th>
          <th scope="col">Version</th>
          <th scope="col" aria-label="Actions" />
        </tr>
      </thead>
      <tbody>
        {playtests.map((p) => (
          <tr key={p.id}>
            <th scope="row">
              <button type="button" className="playtest-open" onClick={() => showPlaytest(p.id)}>
                {when(p.started)}
              </button>
            </th>
            <td>{p.table}</td>
            <td>{p.players.join(', ')}</td>
            <td className={p.recording ? 'playtest-recording' : undefined}>{duration(p)}</td>
            <td>{p.changes}</td>
            <td>{p.notes}</td>
            <td>{p.rating ?? '–'}</td>
            <td className="playtest-version">{versionOf(p)}</td>
            <td>
              {!p.recording && (
                <IconButton
                  icon="trash"
                  label={`Delete the playtest from ${when(p.started)}`}
                  title="Delete playtest"
                  onClick={() => onDelete(p)}
                />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
