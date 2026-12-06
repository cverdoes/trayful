// How a project file's text on the Project page stands against the file.

/** How the text shown stands against its file. */
export type EditorStatus = 'loading' | 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict';

/**
 * The status to show: loading until the file picked is in, and never saved while the
 * text differs from the file, such as after typing on while a save was on its way.
 */
export function savedStatus(ready: boolean, changed: boolean, status: EditorStatus): EditorStatus {
  if (!ready) return 'loading';
  if (status === 'saved' && changed) return 'unsaved';
  if (status === 'unsaved' && !changed) return 'saved';
  return status;
}
