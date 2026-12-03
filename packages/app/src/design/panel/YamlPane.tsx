import { sameValue } from '@trayful/formats/browser';
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { fetchTypeText } from '../api';
import { editFromPane, projectId, useDesign } from '../store';
import { readType, typeYaml } from '../yaml';

/**
 * The type as its library file holds it, comments and all, to read, copy or edit.
 * Text that reads as a valid type changes the draft at once and is saved as typed;
 * what is wrong with any other text shows under it, and nothing is saved meanwhile.
 */
export function YamlPane() {
  const draft = useDesign((s) => s.draft);
  const saved = useDesign((s) => s.saved);
  const inFile = useDesign((s) => (s.draft ? s.library?.types[s.draft.id] : undefined));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const id = draft?.id;

  // Takes the text from the file after each save, unless the draft came from typing here.
  useEffect(() => {
    if (!open || !id) return;
    const { draft: now, paneText } = useDesign.getState();
    if (paneText && now && sameValue(paneText.type, now)) return;
    let stale = false;
    const show = (next: string) => {
      if (stale) return;
      setText(next);
      setProblems([]);
    };
    if (inFile) void fetchTypeText(projectId(), id).then((r) => show(r.text));
    else if (now) show(typeYaml(now));
    return () => {
      stale = true;
    };
  }, [open, id, inFile, saved]);

  if (!draft) return null;
  const change = (next: string) => {
    setText(next);
    const read = readType(next, draft.id);
    setProblems(read.problems);
    if (read.type) editFromPane(next, read.type);
  };
  return (
    <section className="design-yaml">
      <Button variant="quiet" icon="code" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide YAML' : 'Edit YAML'}
      </Button>
      {open && (
        <>
          <textarea
            aria-label="YAML"
            className="design-yaml-text"
            spellCheck={false}
            value={text}
            rows={Math.min(30, text.split('\n').length + 1)}
            onChange={(e) => change(e.target.value)}
          />
          {problems.length > 0 && (
            <ul className="design-yaml-problems" aria-live="polite">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
