// One project file open as text on the Project page: loaded from the server, edited
// in the browser, and saved whole when the host presses Save.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store';
import { fetchFileText, saveFileText } from '../api';
import { projectId } from '../store';

/** How the text shown stands against its file. */
export type EditorStatus = 'loading' | 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict';

export interface FileEditor {
  text: string;
  status: EditorStatus;
  /** Why the last save was refused, such as the problems the text would cause. */
  message?: string;
  /** Whether the text differs from the file. */
  changed: boolean;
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

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Edits `file`. When the project's files change, here or elsewhere, the text is
 * read again, unless it has changes of its own, which a save then checks against.
 */
export function useFileEditor(file: string): FileEditor {
  const version = useStore((s) => s.view?.version);
  const [loaded, setLoaded] = useState<Loaded>();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<EditorStatus>('loading');
  const [message, setMessage] = useState<string>();
  /** Bumped by Reload, to read the file again even over changes. */
  const [reloads, setReloads] = useState(0);
  const changed = loaded?.file === file && text !== loaded.saved;
  const keep = useRef(false);
  keep.current = changed;
  const lastReload = useRef(reloads);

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
    if (!loaded) return;
    const sent = text;
    setStatus('saving');
    void saveFileText(projectId(), file, { text: sent, baseHash }).then((result) => {
      if (result.ok) {
        setLoaded({ file, saved: sent, baseHash: result.baseHash });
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
    status,
    message,
    changed,
    edit: (next) => {
      setText(next);
      setStatus('unsaved');
    },
    save: () => write(loaded?.baseHash),
    reload: () => setReloads((n) => n + 1),
    keepMine: () => write(undefined),
  };
}
