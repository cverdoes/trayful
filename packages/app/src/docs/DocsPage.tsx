// The page at `?docs=<file>`: one page of the documentation that ships with Trayful,
// read from the server, so it matches the installed version and works offline. The
// help in the designer links here, in a tab of its own.
import { useEffect, useState } from 'react';
import { json } from '../http';
import { route } from '../route';
import { docHtml } from './markdown';

export function DocsPage() {
  const file = route().docs ?? 'README.md';
  const page = useDoc(file);
  useEffect(() => {
    if (!page || 'error' in page) return;
    document.title = `${page.title} · Trayful`;
    // The page arrived after the browser looked for the anchor, so look again.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [page]);
  return (
    <main className="docs-page">
      <nav className="docs-nav">
        <a href="?docs=README.md">Trayful documentation</a>
      </nav>
      {!page && <p className="muted">Loading…</p>}
      {page && 'error' in page && (
        <p className="error" role="alert">
          {page.error}
        </p>
      )}
      {page && 'html' in page && (
        // The HTML comes from the documentation that ships with Trayful; markdown.ts
        // lets no raw HTML through but anchors.
        <article className="docs-text" dangerouslySetInnerHTML={{ __html: page.html }} />
      )}
    </main>
  );
}

type Doc = { title: string; html: string } | { error: string };

function useDoc(file: string): Doc | undefined {
  const [doc, setDoc] = useState<Doc>();
  useEffect(() => {
    let current = true;
    fetch(`/api/docs/${file.split('/').map(encodeURIComponent).join('/')}`)
      .then(async (response) => {
        if (!response.ok) await json(response);
        const text = await response.text();
        const title =
          text
            .split('\n')
            .find((line) => line.startsWith('# '))
            ?.slice(2) ?? file;
        if (current) setDoc({ title, html: docHtml(text, file) });
      })
      .catch((err: unknown) => current && setDoc({ error: (err as Error).message }));
    return () => {
      current = false;
    };
  }, [file]);
  return doc;
}
