import { useEffect, useState } from 'react';
import { route, showDesignPage, showTypeInAddress, useAddress } from '../route';
import { useStore } from '../store';
import { migrateProject } from './api';
import { ModeTitle } from '../ModeTitle';
import { openPlay, usePlayKey } from '../modes';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Status, type StatusTone } from '../ui/Status';
import { AssetsPage } from './assets/AssetsPage';
import { DesignCanvas } from './canvas/DesignCanvas';
import { Inspector } from './panel/Inspector';
import { NewTypeDialog } from './panel/NewTypeDialog';
import { SamplePicker } from './panel/SamplePicker';
import {
  keepMine,
  loadLibrary,
  openType,
  projectChanged,
  reloadType,
  undo,
  useDesign,
  type SaveStatus,
} from './store';
import { explainRefusal } from './refusal';
import { ProjectPage } from './project/ProjectPage';
import { RulesPage } from './project/RulesPage';
import { TrayPage } from './tray/TrayPage';
import { switchTo, TypeList } from './panel/TypeList';
import { UndoButtons } from './panel/UndoButtons';
import { YamlPane } from './panel/YamlPane';
import { takeDesignTour, useDesignTour } from '../tour/designTour';
import { Tour } from '../tour/Tour';
import { Menu, type MenuItem } from '../ui/Menu';

/**
 * Design mode: the project's components, saved to its library files as you go,
 * and the images and colours they use.
 */
export function Designer() {
  const view = useStore((s) => s.view);
  const host = useStore((s) => s.me?.host);
  const newTypeOpen = useDesign((s) => s.newTypeOpen);
  const opened = useDesign((s) => s.draft !== undefined);
  useAddress();
  const { page } = route();
  useDesignTour(opened && page === 'components');
  useFollowProject();
  usePlayKey();
  const shown = useDesign((s) => s.draft?.id);
  useEffect(() => {
    // Until a type is open the address keeps the one it asks for.
    if (shown) showTypeInAddress(shown);
  }, [shown]);
  if (!view) return <div className="loading">Loading…</div>;
  if (!host) return <div className="loading">Only the host can design components.</div>;
  if (view.legacy) return <MigrateNotice project={view.project} />;
  const tab = (label: string, chosen: boolean, onClick: () => void) => (
    <button
      type="button"
      className={chosen ? 'tab chosen' : 'tab'}
      aria-pressed={chosen}
      onClick={onClick}
    >
      {label}
    </button>
  );
  return (
    <div className={`designer ${page}`}>
      <header className="toolbar design-toolbar">
        <ModeTitle mode="design" />
        <nav className="design-tabs" data-tour="design-tabs" aria-label="Pages">
          {tab('Components', page === 'components', () => showDesignPage('components'))}
          {tab('Inventory', page === 'tray', () => showDesignPage('tray'))}
          {tab('Assets', page === 'assets', () => showDesignPage('assets'))}
          {tab('Rules', page === 'rules', () => showDesignPage('rules'))}
          {tab('Project', page === 'files', () => showDesignPage('files'))}
        </nav>
        <DesignHelp />
      </header>
      {page === 'assets' && <AssetsPage />}
      {page === 'rules' && <RulesPage />}
      {page === 'files' && <ProjectPage />}
      {page === 'tray' && (
        <>
          <TypeList />
          <TrayPage />
        </>
      )}
      {page === 'components' && (
        <>
          <TypeList />
          <main className="design-main">
            <ComponentHeader />
            <DesignCanvas />
            <YamlPane />
          </main>
          <Inspector />
        </>
      )}
      {newTypeOpen && <NewTypeDialog />}
      <Tour />
    </div>
  );
}

/**
 * Loads the library once, then follows changes to the project files, wherever they
 * come from. Back from the table the type shown stays, unless the address asks for
 * another, as it does for the selected piece's type.
 */
function useFollowProject() {
  const version = useStore((s) => s.view?.version);
  useEffect(() => {
    const { view } = useStore.getState();
    if (version === undefined || !view) return;
    const { draft } = useDesign.getState();
    if (draft) {
      const wanted = view.types[route().type ?? ''];
      void projectChanged(view.types).then(() => wanted && switchTo(wanted));
      return;
    }
    void loadLibrary().then(() => {
      const wanted = route().type;
      openType(view.types[wanted ?? ''] ?? Object.values(view.types)[0]);
    });
  }, [version]);
}

/** The guide to designing components, and the tour of the designer. */
const HELP_ITEMS: MenuItem[] = [
  {
    label: 'Open the guide',
    icon: 'info',
    hint: 'How to design components, in a new tab',
    onSelect: () => window.open('?docs=howto/design-components.md', '_blank', 'noopener'),
  },
  {
    label: 'Take the tour',
    icon: 'help',
    hint: 'A short tour of the designer, one part at a time',
    onSelect: takeDesignTour,
  },
];

function DesignHelp() {
  return (
    <div className="design-help" data-tour="design-help">
      <Menu label="Help" button={{ kind: 'icon', icon: 'help' }} items={HELP_ITEMS} />
    </div>
  );
}

/** What the save status shows: how it reads, and a few words. */
const STATUS: Record<SaveStatus, { tone: StatusTone; text: string }> = {
  saved: { tone: 'ok', text: 'Saved' },
  unsaved: { tone: 'quiet', text: 'Saving soon…' },
  saving: { tone: 'busy', text: 'Saving…' },
  invalid: { tone: 'bad', text: 'Not saved: fix the problems on the right' },
  conflict: { tone: 'bad', text: 'Not saved' },
  failed: { tone: 'bad', text: 'Not saved' },
};

/**
 * The head of the Components page: the component shown and the file that holds it,
 * with the design that fills its faces, whether it is saved, and undo and redo.
 */
function ComponentHeader() {
  const draft = useDesign((s) => s.draft);
  const file = useDesign((s) => (s.draft ? s.library?.types[s.draft.id] : undefined));
  if (!draft) return null;
  return (
    <PageHeader title={draft.name ?? draft.id} subtitle={file && `in ${file}`}>
      <SamplePicker />
      <SaveState file={file} />
      <UndoButtons />
      <Button icon="dice" data-tour="try-it" onClick={() => openPlay(draft.id)}>
        Try it on the table
      </Button>
    </PageHeader>
  );
}

/** Whether the type is saved, and what to do when it could not be. */
function SaveState({ file }: Readonly<{ file: string | undefined }>) {
  const status = useDesign((s) => s.status);
  const message = useDesign((s) => s.message);
  const refusal = useDesign((s) => s.refusal);
  return (
    <>
      <Status
        tone={STATUS[status].tone}
        title={status === 'saved' && file ? `Saved to ${file}` : undefined}
      >
        {STATUS[status].text}
        {message && <span className="error">{message}</span>}
      </Status>
      {status === 'failed' && refusal && (
        <Button onClick={() => void explainRefusal(refusal).then((back) => back && undo())}>
          Why?
        </Button>
      )}
      {status === 'conflict' && (
        <>
          <Button onClick={() => void reloadType()}>Reload</Button>
          <Button onClick={() => void keepMine()}>Keep mine</Button>
        </>
      )}
    </>
  );
}

/**
 * A project in the first file format plays as it is, but is only designed after
 * its files are rewritten in the current one.
 */
function MigrateNotice({ project }: Readonly<{ project: string }>) {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const migrate = () => {
    setState({ busy: true });
    migrateProject(project).then(
      () => setState({ busy: false }),
      (err: unknown) =>
        setState({ busy: false, error: err instanceof Error ? err.message : String(err) }),
    );
  };
  return (
    <div className="loading migrate-notice">
      <p>
        This project was made for an earlier Trayful. It plays as it is, but its components can only
        be designed once its files are in the current format.
      </p>
      <p>
        <button type="button" disabled={state.busy} onClick={migrate}>
          Update the project files
        </button>
      </p>
      <p className="muted">
        The same as <code>trayful migrate</code>. Keep a copy, or commit the folder first, if you
        want the old files.
      </p>
      {state.error && <p className="error">{state.error}</p>}
    </div>
  );
}
