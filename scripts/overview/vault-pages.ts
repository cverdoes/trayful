/**
 * The vault's notes made from hand-written pages: the pages in `architecture/` (the
 * decisions and the glossary split into a note per entry), the user docs in `docs/`, a
 * few pages from the repository root, and the Home note that leads to everything.
 */
import type { Concept, Model } from './model.js';
import {
  keyTypeTargets,
  notePath,
  safeName,
  wikilink,
  type RepoPage,
  type Target,
} from './vault-links.js';
import { cell, convertMarkdown, list, note, type Converter, type Note } from './vault-markdown.js';

/** Pages from the repository root that get a note in the Contributing folder. */
export const ROOT_PAGES = ['CLAUDE.md', 'REVIEW.md', 'CONTRIBUTING.md', 'CHANGELOG.md'];

/** The title of a root page: its first heading. */
function rootTitle(file: string, markdown: string): string {
  return /^# (.+)$/m.exec(markdown)?.[1] ?? file;
}

/** Every page that has a note of its own, by repository path, so relative links can find it. */
export function repoPages(model: Model, roots: Map<string, string>): Map<string, RepoPage> {
  const pages = new Map<string, RepoPage>();
  for (const c of model.concepts) {
    pages.set(c.path, { file: c.path, note: notePath.concept(c), markdown: c.markdown });
  }
  for (const d of model.docs) {
    const file = `docs/${d.path}`;
    pages.set(file, { file, note: notePath.doc(d), markdown: d.markdown });
  }
  for (const [file, markdown] of roots) {
    pages.set(file, {
      file,
      note: `Contributing/${safeName(rootTitle(file, markdown))}`,
      markdown,
    });
  }
  pages.set('docs/README.md', { file: 'docs/README.md', note: notePath.home(), markdown: '' });
  pages.set('README.md', { file: 'README.md', note: notePath.home(), markdown: '' });
  return pages;
}

interface Section {
  number: number;
  title: string;
  body: string;
}

/** Splits the decisions page into its intro and its `## N. Title` sections. */
export function splitDecisions(markdown: string): { intro: string; sections: Section[] } {
  const [intro = '', ...rest] = markdown.split(/^(?=## \d+\. )/m);
  const sections = rest.map((part) => {
    const [, number = '0', title = ''] = /^## (\d+)\. (.+)$/m.exec(part) ?? [];
    return { number: Number(number), title, body: part.replace(/^## .+\n/, '').trim() };
  });
  return { intro, sections };
}

function decisionNotes(conv: Converter, concept: Concept): Note[] {
  const { intro, sections } = splitDecisions(concept.markdown);
  const decisions = sections.map((s) =>
    note(
      notePath.decision(s.number, s.title),
      { tags: ['decision'], number: s.number },
      `${convertMarkdown(conv, concept.path, s.body)}\n\nOne of ${wikilink({ note: notePath.concept(concept), label: 'the decisions behind the shape' })}.`,
    ),
  );
  // The page keeps each decision's heading, so links to `decisions.md#…` still land, and embeds its note.
  const embeds = sections.map(
    (s) => `## ${s.number}. ${s.title}\n\n![[${notePath.decision(s.number, s.title)}]]`,
  );
  const page = note(
    notePath.concept(concept),
    { tags: ['concept', concept.kind], summary: concept.summary },
    `# ${concept.title}\n\n${convertMarkdown(conv, concept.path, intro).trim()}\n\n${embeds.join('\n\n')}`,
  );
  return [page, ...decisions];
}

/** The rows of the glossary's table: word, meaning, and where it lives in the code. */
export function glossaryRows(markdown: string): string[][] {
  return markdown
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.trim()),
    );
}

function glossaryNotes(conv: Converter, concept: Concept): Note[] {
  const rows = glossaryRows(concept.markdown);
  const terms = rows.map(([word = '', meaning = '', code = '']) =>
    note(
      notePath.term(word),
      { tags: ['term'], aliases: word.split(',').map((w) => w.trim()) },
      `# ${word}\n\n${convertMarkdown(conv, concept.path, meaning)}\n\n**In the code:** ${convertMarkdown(conv, concept.path, code.replaceAll('\\|', '|'))}\n\nFrom the ${wikilink({ note: notePath.concept(concept), label: 'glossary' })}.`,
    ),
  );
  const table = rows.map(
    ([word = '', meaning = ''], i) =>
      `| ${wikilink({ note: terms[i]!.path, label: word }, word, true)} | ${cell(convertMarkdown(conv, concept.path, meaning))} |`,
  );
  const page = note(
    notePath.concept(concept),
    { tags: ['concept', concept.kind], summary: concept.summary },
    `# ${concept.title}\n\n${concept.summary}\n\n| Word | Meaning |\n| --- | --- |\n${table.join('\n')}`,
  );
  return [page, ...terms];
}

function conceptNote(conv: Converter, concept: Concept): Note[] {
  if (concept.slug === 'decisions') return decisionNotes(conv, concept);
  if (concept.slug === 'glossary') return glossaryNotes(conv, concept);
  if (concept.slug === 'index') return [];
  return [
    note(
      notePath.concept(concept),
      { tags: ['concept', concept.kind], summary: concept.summary, source: concept.path },
      `# ${concept.title}\n\n_${concept.summary}_\n\n${convertMarkdown(conv, concept.path, concept.markdown)}`,
    ),
  ];
}

/** Notes for the pages in `architecture/`, the user docs and the root pages. */
export function pageNotes(model: Model, conv: Converter, roots: Map<string, string>): Note[] {
  const concepts = model.concepts.flatMap((c) => conceptNote(conv, c));
  const docs = model.docs.map((d) =>
    note(
      notePath.doc(d),
      { tags: ['docs', d.section], source: `docs/${d.path}` },
      convertMarkdown(conv, `docs/${d.path}`, d.markdown),
    ),
  );
  const rootNotes = [...roots].map(([file, markdown]) =>
    note(
      conv.pages.get(file)!.note,
      { tags: ['contributing'], source: file },
      convertMarkdown(conv, file, markdown),
    ),
  );
  return [...concepts, ...docs, ...rootNotes];
}

function conceptLinks(model: Model, kind: Concept['kind']): string {
  return list(
    model.concepts
      .filter((c) => c.kind === kind && c.slug !== 'index')
      .map((c) => `${wikilink({ note: notePath.concept(c), label: c.title })}: ${c.summary}`),
  );
}

/** The note the vault opens on: what Trayful is and a way into every folder. */
export function homeNote(model: Model, conv: Converter, roots: Map<string, string>): Note {
  const intro = model.concepts.find((c) => c.slug === 'index');
  const folder = (name: string) => wikilink({ note: notePath.index(name), label: name });
  const docsOf = (section: string) =>
    list(
      model.docs
        .filter((d) => d.section === section)
        .map((d) => wikilink({ note: notePath.doc(d), label: d.title })),
    );
  const keyTypes = keyTypeTargets(conv.registry).map((t: Target) => wikilink(t));
  const rootLinks = [...roots.keys()].map((file) =>
    wikilink({ note: conv.pages.get(file)!.note, label: file }),
  );
  const body = `# Trayful

Where your games come together: a boardgame prototyping table for people and AI agents. This vault is generated from the repository by \`pnpm docs:vault\`, at commit [\`${model.commit.slice(0, 7)}\`](https://github.com/cverdoes/trayful/commit/${model.commit}); edit the repository, not the notes.

${intro ? convertMarkdown(conv, intro.path, intro.markdown) : ''}

## Start here

${conceptLinks(model, 'onboarding')}

## Deep dives

${conceptLinks(model, 'interaction')}

${conceptLinks(model, 'concept')}

## The code

- ${folder('Packages')}, ${folder('Modules')} and ${folder('Libraries')}
- What the outside world calls: ${folder('Commands')}, ${folder('Messages')}, ${folder('MCP tools')}, ${folder('Routes')} and ${folder('CLI')}
- The key types: ${keyTypes.join(', ')}

## For game designers

${docsOf('guide')}

**HOWTO guides**

${docsOf('howto')}

**Format reference**

${docsOf('reference')}

## Contributing

${conceptLinks(model, 'contributing')}
${list(rootLinks)}
`;
  return note(notePath.home(), { tags: ['index'], commit: model.commit }, body);
}
