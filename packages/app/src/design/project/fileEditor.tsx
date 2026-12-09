// One project file open as text: loaded from the server, edited in the browser, and
// saved whole when the host presses Save. The Project and Rules pages both edit files so.
// It is part of those pages, moved out to share, and is tested with them in the browser.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store';
import type { StatusTone } from '../../ui/Status';
import { fetchFileText, saveFileText } from '../api';
import { projectId } from '../store';
import { savedStatus, type EditorStatus } from './status';

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What the save status shows: how it reads, and a few words. */
export const STATUS: Record<EditorStatus, { tone: StatusTone; text: string }> = {
  loading: { tone: 'busy', text: 'Loading…' },
  saved: { tone: 'ok', text: 'Saved' },
  unsaved: { tone: 'quiet', text: 'Not saved yet' },
  saving: { tone: 'busy', text: 'Saving…' },
  failed: { tone: 'bad', text: 'Not saved' },
  conflict: { tone: 'bad', text: 'Not saved' },
};

export interface FileEditor {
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
 * With no file there is nothing to edit.
 */
export function useFileEditor(file: string | undefined): FileEditor {
  const version = useStore((s) => s.view?.version);
  const [loaded, setLoaded] = useState<Loaded>();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<EditorStatus>('loading');
  const [message, setMessage] = useState<string>();
  /** Bumped by Reload, to read the file again even over changes. */
  const [reloads, setReloads] = useState(0);
  const ready = file !== undefined && loaded?.file === file;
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
    if (!file || (keep.current && !forced)) return;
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
    if (!file || !loaded || !ready) return;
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
