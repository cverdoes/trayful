import { useState } from 'react';
import { useStore } from '../../store';
import { Button } from '../../ui/Button';
import { ask, confirm } from '../../ui/dialogs';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { PageHeader } from '../../ui/PageHeader';
import { Status } from '../../ui/Status';
import { rulesHtml } from '../../rules/markdown';
import { addRules, deleteRules } from '../api';
import { projectId } from '../store';
import { errorText, STATUS, useFileEditor, type FileEditor } from './fileEditor';

/**
 * The rules and player aids: Markdown files players read at the table. Each is
 * written on the left and shown on the right as players will see it.
 */
export function RulesPage() {
  const rules = useStore((s) => s.view?.rules ?? []);
  const [picked, setPicked] = useState<string>();
  const [message, setMessage] = useState<string>();
  const chosen = rules.find((r) => r.file === picked)?.file ?? rules[0]?.file;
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
  const start = async () => {
    const title = await ask({
      title: 'New rules or player aid',
      text: 'It becomes a Markdown file in the rules folder, with this as its heading.',
      label: 'Title',
      value: rules.length ? 'Player aid' : 'Rules',
      action: 'Start',
    });
    if (!title) return;
    setMessage(undefined);
    addRules(projectId(), title).then(
      ({ file }) => setPicked(file),
      (err: unknown) => setMessage(errorText(err)),
    );
  };
  return (
    <>
      <nav className="design-types" aria-label="Rules list">
        <button type="button" className="design-type-new" onClick={() => void start()}>
          <Icon name="plus" /> New document
        </button>
        <h4>Rules and player aids</h4>
        <ul>
          {rules.map((r) => (
            <li key={r.file} className={r.file === chosen ? 'chosen' : undefined}>
              <button
                type="button"
                aria-current={r.file === chosen}
                onClick={() => void open(r.file)}
              >
                <span className="design-type-name">{r.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {chosen ? (
        <RulesEditor
          file={chosen}
          editor={editor}
          message={message}
          deleted={() => setPicked(undefined)}
          failed={setMessage}
        />
      ) : (
        <main className="project-page" aria-label="Rules">
          {message && (
            <p className="error project-file-error" role="alert">
              {message}
            </p>
          )}
          <EmptyState icon="book" title="No rules yet">
            Write the rules, a turn summary or a scoring aid in Markdown. Players read them in the{' '}
            <b>Rules</b> panel at the table, and agents read them before they play.
          </EmptyState>
        </main>
      )}
    </>
  );
}

/** One rules document: its Markdown, and beside it the document as players see it. */
function RulesEditor({
  file,
  editor,
  message,
  deleted,
  failed,
}: Readonly<{
  file: string;
  editor: FileEditor;
  message: string | undefined;
  deleted: () => void;
  failed: (message: string) => void;
}>) {
  const view = useStore((s) => s.view);
  const html = view
    ? rulesHtml(editor.text, { project: view.project, version: view.version, file })
    : '';
  return (
    <main className="project-page rules-page" aria-label="Rules">
      <RulesHeader file={file} editor={editor} deleted={deleted} failed={failed} />
      {[message, editor.message].map(
        (text) =>
          text && (
            <p key={text} className="error project-file-error" role="alert">
              {text}
            </p>
          ),
      )}
      <div className="rules-edit">
        <textarea
          aria-label={`Markdown of ${file}`}
          className="project-file-text"
          value={editor.text}
          readOnly={!editor.ready}
          onChange={(e) => editor.edit(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
              e.preventDefault();
              editor.save();
            }
          }}
        />
        <article
          className="docs-text rules-text rules-preview"
          aria-label="How players see it"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </main>
  );
}

/** The document's title, whether it is saved, Save, and a menu to delete it. */
function RulesHeader({
  file,
  editor,
  deleted,
  failed,
}: Readonly<{
  file: string;
  editor: FileEditor;
  deleted: () => void;
  failed: (message: string) => void;
}>) {
  const title = useStore((s) => s.view?.rules.find((r) => r.file === file)?.title ?? file);
  const { status } = editor;
  const remove = async () => {
    const yes = await confirm({
      title: `Delete "${title}"?`,
      text: `Its file, ${file}, is deleted. Players no longer see it at the table.`,
      action: 'Delete',
      danger: true,
    });
    if (yes) deleteRules(projectId(), file).then(deleted, (err: unknown) => failed(errorText(err)));
  };
  return (
    <PageHeader title={title} subtitle={`In ${file}. Players read it in the Rules panel.`}>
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
      <Menu
        label={`Actions for ${title}`}
        button={{ kind: 'icon', icon: 'more' }}
        items={[{ label: 'Delete', icon: 'trash', danger: true, onSelect: () => void remove() }]}
      />
    </PageHeader>
  );
}
