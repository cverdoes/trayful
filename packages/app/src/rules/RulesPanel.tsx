// The rules and player aids beside the table, for everyone at it. The panel stays open
// while people play, so it does not cover the table the way a dialog would.
import { useState, type MouseEvent } from 'react';
import { useStore } from '../store';
import { IconButton } from '../ui/Button';
import { rulesHtml } from './markdown';

export function RulesPanel() {
  const view = useStore((s) => s.view);
  const [picked, setPicked] = useState<string>();
  const rules = view?.rules ?? [];
  const shown = rules.find((r) => r.file === picked) ?? rules[0];
  if (!view || !shown) return null;
  const close = () => useStore.setState({ rulesOpen: false });
  const html = rulesHtml(shown.text, {
    project: view.project,
    version: view.version,
    file: shown.file,
  });
  return (
    <aside
      className="rules-panel"
      aria-label="Rules"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      }}
    >
      <header className="rules-panel-head">
        {rules.length > 1 ? (
          <select
            aria-label="Document"
            value={shown.file}
            onChange={(e) => setPicked(e.target.value)}
          >
            {rules.map((r) => (
              <option key={r.file} value={r.file}>
                {r.title}
              </option>
            ))}
          </select>
        ) : (
          <h2>{shown.title}</h2>
        )}
        <IconButton icon="x" label="Close the rules" onClick={close} />
      </header>
      <article
        className="docs-text rules-text"
        onClick={followAnchor}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </aside>
  );
}

/** A link to a heading scrolls the panel to it, leaving the page's address as it is. */
function followAnchor(e: MouseEvent<HTMLElement>): void {
  const link = (e.target as HTMLElement).closest('a');
  const href = link?.getAttribute('href');
  if (!href?.startsWith('#')) return;
  e.preventDefault();
  e.currentTarget.querySelector(`[id="${CSS.escape(href.slice(1))}"]`)?.scrollIntoView();
}
