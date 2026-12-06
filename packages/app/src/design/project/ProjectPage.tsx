import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store';
import { Chip } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ask, confirm } from '../../ui/dialogs';
import { Menu } from '../../ui/Menu';
import { PageHeader } from '../../ui/PageHeader';
import { Status, type StatusTone } from '../../ui/Status';
import {
  deleteSetup,
  fetchFileText,
  fetchProjectFiles,
  renameSetup,
  saveFileText,
  setDefaultSetup,
  type ProjectFile,
} from '../api';
import { projectId } from '../store';
import { savedStatus, type EditorStatus } from './status';

const MANIFEST = 'trayful.yaml';

/** Runs a change to the project's setups; a refusal comes back as the message to show. */
type Run = (change: () => Promise<unknown>) => void;

/**
 * The project's own files: its setups, which can be renamed, deleted or made the
 * one new tables start from, and every YAML file it loads, to read and edit as text.
 */
export function ProjectPage() {
  const files = useProjectFiles();
  const [picked, setPicked] = useState(MANIFEST);
  const [message, setMessage] = useState<string>();
  // A file that is gone, such as a deleted setup, gives way to the manifest.
  const chosen = files.length === 0 || files.some((f) => f.file === picked) ? picked : MANIFEST;
  const editor = useFileEditor(chosen);

  const open = async (file: string) => {
    if (file === chosen) return;
    const drop =
      !editor.changed ||
      (await confirm({
        title: 'Drop the changes?',
        text: `The changes to ${chosen} are not saved.`,
        action: 'Drop changes',
        danger: true,
      }));
    if (drop) setPicked(file);
  };
  const run: Run = (change) => {
    setMessage(undefined);
    change().catch((err: unknown) => setMessage(errorText(err)));
  };
  return (
    <>
      <FileList files={files} chosen={chosen} open={(f) => void open(f)} run={run} />
      <main className="project-page" aria-label="Project files">
        <FileHeader file={files.find((f) => f.file === chosen)} editor={editor} />
        {[message, editor.message].map(
          (text) =>
            text && (
              <p key={text} className="error project-file-error" role="alert">
                {text}
              </p>
            ),
        )}
        <textarea
          aria-label={`YAML of ${chosen}`}
          className="project-file-text"
          spellCheck={false}
          value={editor.text}
          // Until the file picked has loaded, the text is another file's: nothing to type into.
          readOnly={!editor.ready}
          onChange={(e) => editor.edit(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
              e.preventDefault();
              editor.save();
            }
          }}
        />
      </main>
    </>
  );
}

/** The project's files, read again whenever they change. */
function useProjectFiles(): ProjectFile[] {
  const version = useStore((s) => s.view?.version);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  useEffect(() => {
    let current = true;
    fetchProjectFiles(projectId()).then(
      (got) => current && setFiles(got),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [version]);
  return files;
}

const GROUPS: { title: string; kinds: ProjectFile['kind'][] }[] = [
  { title: 'Setups', kinds: ['setup'] },
  { title: 'Project', kinds: ['manifest', 'inventory', 'assets'] },
  { title: 'Libraries', kinds: ['library'] },
];

/** The files by what they are for, setups first; the setup shown has a menu of what can be done with it. */
function FileList({
  files,
  chosen,
  open,
  run,
}: Readonly<{ files: ProjectFile[]; chosen: string; open: (file: string) => void; run: Run }>) {
  return (
    <nav className="design-types" aria-label="Project file list">
      {GROUPS.map(({ title, kinds }) => {
        const shown = files.filter((f) => kinds.includes(f.kind));
        return (
          <div key={title}>
            <h4>{title}</h4>
            {shown.length === 0 && title === 'Setups' && (
              <p className="muted project-files-none">
                None yet. On the table, <b>Save as setup…</b> in the <b>More</b> menu makes one.
              </p>
            )}
            <ul>
              {shown.map((f) => (
                <FileRow key={f.file} file={f} chosen={f.file === chosen} open={open} run={run} />
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function FileRow({
  file,
  chosen,
  open,
  run,
}: Readonly<{ file: ProjectFile; chosen: boolean; open: (file: string) => void; run: Run }>) {
  const setups = useStore((s) => s.view?.setups ?? []);
  const fallback = useStore((s) => s.view?.setup);
  const setup = file.setup === undefined ? undefined : setups.find((s) => s.id === file.setup);
  return (
    <li className={chosen ? 'chosen' : undefined}>
      <button type="button" aria-current={chosen} onClick={() => open(file.file)}>
        <span className="design-type-name">{setup?.name ?? file.file}</span>
        {setup && setup.id === fallback && <Chip>Default</Chip>}
      </button>
      {chosen && setup && (
        <SetupMenu id={setup.id} name={setup.name} isDefault={setup.id === fallback} run={run} />
      )}
    </li>
  );
}

/** What can be done with a setup: rename it, start new tables from it, or delete it. */
function SetupMenu({
  id,
  name,
  isDefault,
  run,
}: Readonly<{ id: string; name: string; isDefault: boolean; run: Run }>) {
  const project = projectId();
  const rename = async () => {
    const to = await ask({
      title: `Rename "${name}"`,
      text: `Tables and trayful.yaml still name it "${id}", after its file.`,
      label: 'New name',
      value: name,
      action: 'Rename',
    });
    if (to && to !== name) run(() => renameSetup(project, id, to));
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Delete the setup "${name}"?`,
      text: isDefault
        ? 'Its file is deleted, and new tables lay everything out in rows until you pick another setup.'
        : 'Its file is deleted. Tables made from it keep what is on them.',
      action: 'Delete',
      danger: true,
    });
    if (yes) run(() => deleteSetup(project, id));
  };
  return (
    <Menu
      label={`Actions for ${name}`}
      button={{ kind: 'icon', icon: 'more' }}
      items={[
        { label: 'Rename…', icon: 'edit', onSelect: () => void rename() },
        isDefault
          ? {
              label: 'Remove as default',
              hint: 'New tables lay everything out in rows.',
              icon: 'x',
              onSelect: () => run(() => setDefaultSetup(project, null)),
            }
          : {
              label: 'Make it the default',
              hint: 'New tables start from this setup.',
              icon: 'check',
              onSelect: () => run(() => setDefaultSetup(project, id)),
            },
        { label: 'Delete', icon: 'trash', danger: true, onSelect: () => void remove() },
      ]}
    />
  );
}

/** What the save status shows: how it reads, and a few words. */
const STATUS: Record<EditorStatus, { tone: StatusTone; text: string }> = {
  loading: { tone: 'busy', text: 'Loading…' },
  saved: { tone: 'ok', text: 'Saved' },
  unsaved: { tone: 'quiet', text: 'Not saved yet' },
  saving: { tone: 'busy', text: 'Saving…' },
  failed: { tone: 'bad', text: 'Not saved' },
  conflict: { tone: 'bad', text: 'Not saved' },
};

/** The file shown, whether its text is saved, and Save. */
function FileHeader({
  file,
  editor,
}: Readonly<{ file: ProjectFile | undefined; editor: FileEditor }>) {
  const setup = useStore((s) => s.view?.setups.find((x) => x.id === file?.setup));
  const { status } = editor;
  return (
    <PageHeader
      title={setup?.name ?? file?.file ?? MANIFEST}
      subtitle={
        setup ? `Setup "${setup.id}", in ${file?.file}` : DESCRIPTIONS[file?.kind ?? 'manifest']
      }
    >
      <Status tone={STATUS[status].tone}>{STATUS[status].text}</Status>
      {status === 'conflict' ? (
        <>
          <Button onClick={editor.reload}>Reload</Button>
          <Button onClick={editor.keepMine}>Keep mine</Button>
        </>
      ) : (
        <>
          <Button disabled={!editor.changed} onClick={editor.reload}>
            Undo changes
          </Button>
          <Button variant="primary" disabled={!editor.changed} onClick={editor.save}>
            Save
          </Button>
        </>
      )}
    </PageHeader>
  );
}

/** What each kind of file holds, under its name. */
const DESCRIPTIONS: Record<ProjectFile['kind'], string> = {
  manifest: 'The project: its name, the files it loads, and the setup new tables start from.',
  inventory: 'What is in the box, and how many of each.',
  assets: 'Images and colours, named once and used by any component.',
  setup: 'A starting layout for new tables.',
  library: 'Component types.',
};

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// One project file open as text: loaded from the server, edited in the browser, and
// saved whole when the host presses Save.

interface FileEditor {
  text: string;
  status: EditorStatus;
  /** Why the last save was refused, such as the problems the text would cause. */
  message?: string;
  /** Whether the text differs from the file. */
  changed: boolean;
  /** Whether the text shown is the file's, rather than the last file's while this one loads. */
  ready: boolean;
  edit: (text: string) => void;
  save: () => void;
  /** Drops the changes and shows the file as it is now. */
  reload: () => void;
  /** After a conflict: saves this text over the newer file. */
  keepMine: () => void;
}

interface Loaded {
  file: string;
  /** The text as the file has it, and the version of the file it came from. */
  saved: string;
  baseHash: string;
}

/**
 * Edits `file`. When the project's files change, here or elsewhere, the text is
 * read again, unless it has changes of its own, which a save then checks against.
 */
function useFileEditor(file: string): FileEditor {
  const version = useStore((s) => s.view?.version);
  const [loaded, setLoaded] = useState<Loaded>();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<EditorStatus>('loading');
  const [message, setMessage] = useState<string>();
  /** Bumped by Reload, to read the file again even over changes. */
  const [reloads, setReloads] = useState(0);
  const ready = loaded?.file === file;
  const changed = ready && text !== loaded.saved;
  const keep = useRef(false);
  keep.current = changed;
  const lastReload = useRef(reloads);
  /** The file open now, so a save that ends after another file was picked leaves it alone. */
  const open = useRef(file);
  open.current = file;

  useEffect(() => {
    // Typing is kept when the project reloads; Save checks it against the file.
    const forced = lastReload.current !== reloads;
    lastReload.current = reloads;
    if (keep.current && !forced) return;
    let current = true;
    fetchFileText(projectId(), file).then(
      (got) => {
        if (!current) return;
        setLoaded({ file, saved: got.text, baseHash: got.baseHash });
        setText(got.text);
        setStatus('saved');
        setMessage(undefined);
      },
      (err: unknown) => {
        if (!current) return;
        setStatus('failed');
        setMessage(errorText(err));
      },
    );
    return () => {
      current = false;
    };
  }, [file, version, reloads]);

  const write = (baseHash: string | undefined) => {
    if (!loaded || !ready) return;
    const sent = text;
    setStatus('saving');
    const saving = file;
    void saveFileText(projectId(), saving, { text: sent, baseHash }).then((result) => {
      if (open.current !== saving) return;
      if (result.ok) {
        setLoaded({ file: saving, saved: sent, baseHash: result.baseHash });
        setStatus('saved');
        setMessage(undefined);
      } else {
        setStatus(result.conflict ? 'conflict' : 'failed');
        setMessage(result.message);
      }
    });
  };

  return {
    text,
    // Text typed while a save was on its way is not saved by it.
    status: savedStatus(ready, changed, status),
    message,
    changed,
    ready,
    edit: (next) => {
      setText(next);
      setStatus('unsaved');
    },
    save: () => write(loaded?.baseHash),
    reload: () => setReloads((n) => n + 1),
    keepMine: () => write(undefined),
  };
}
