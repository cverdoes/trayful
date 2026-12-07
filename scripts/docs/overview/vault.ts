/**
 * The Obsidian vault: the same model as the HTML overview, written as linked Markdown
 * notes so the code, the architecture pages and the user docs can be browsed, searched
 * and seen as a graph in Obsidian. Every link is checked before anything is written.
 */
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './config.js';
import { LINK } from './links.js';
import type { Model } from './model.js';
import { sourceUrl } from './pages-code.js';
import { codeNotes } from './vault-code.js';
import { buildVaultRegistry, notePath } from './vault-links.js';
import type { Converter, Note } from './vault-markdown.js';
import { homeNote, pageNotes, repoPages, ROOT_PAGES } from './vault-pages.js';

export interface Vault {
  notes: Note[];
  /** Pictures the notes embed, by repository path. */
  attachments: string[];
}

/** Reads the root pages the vault includes, by repository path. */
export async function readRootPages(): Promise<Map<string, string>> {
  const texts = await Promise.all(ROOT_PAGES.map((f) => readFile(path.join(ROOT, f), 'utf8')));
  return new Map(ROOT_PAGES.map((f, i) => [f, texts[i]!]));
}

export function buildVault(model: Model, roots: Map<string, string>): Vault {
  const conv: Converter = {
    registry: buildVaultRegistry(model),
    pages: repoPages(model, roots),
    sourceUrl: (file) => sourceUrl(model, file),
    attachments: new Set(),
  };
  const notes = [
    homeNote(model, conv, roots),
    ...pageNotes(model, conv, roots),
    ...codeNotes(model, conv),
  ];
  return { notes, attachments: [...conv.attachments].sort((a, b) => a.localeCompare(b)) };
}

/** The headings of a note, as Obsidian matches a `#heading` link against them. */
function headingsOf(text: string): Set<string> {
  return new Set([...text.matchAll(/^#{1,6} (.+)$/gm)].map((m) => m[1]!.trim()));
}

/** Every link that names a note, a heading or a picture the vault does not have. */
export function checkVault(vault: Vault): string[] {
  const notes = new Map(vault.notes.map((n) => [n.path, n.text]));
  const files = new Set(vault.attachments.map(notePath.attachment));
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const n of vault.notes) {
    if (seen.has(n.path)) problems.push(`${n.path}: two notes have this name`);
    seen.add(n.path);
    for (const match of n.text.matchAll(LINK)) {
      const [to = ''] = match[1]!.split(/\\?\|/);
      const [where = '', heading] = to.split('#');
      const target = notes.get(where);
      if (target === undefined && !files.has(where)) problems.push(`${n.path}: no note ${where}`);
      else if (target !== undefined && heading && !headingsOf(target).has(heading)) {
        problems.push(`${n.path}: no heading ${heading} in ${where}`);
      }
    }
  }
  return problems;
}

/** Colours the graph by folder, so packages, modules and pages are easy to tell apart. */
const GRAPH = {
  colorGroups: [
    ['Packages', 0x2f5d50],
    ['Modules', 0x8aa399],
    ['Commands', 0xc9a227],
    ['Messages', 0xc9a227],
    ['MCP tools', 0xb5533c],
    ['Routes', 0x4a7c9b],
    ['CLI', 0x4a7c9b],
    ['Decisions', 0x6b4f3a],
  ].map(([folder, rgb]) => ({ query: `path:"${folder}/"`, color: { a: 1, rgb } })),
};

/** Removes the previous build, keeping `.obsidian/` so Obsidian's own settings survive. */
async function clean(out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const entry of await readdir(out)) {
    if (entry !== '.obsidian') await rm(path.join(out, entry), { recursive: true, force: true });
  }
}

/** Writes the vault into `out`, and returns how many notes it wrote. */
export async function writeVault(vault: Vault, out: string): Promise<number> {
  await clean(out);
  for (const n of vault.notes) {
    const file = path.join(out, `${n.path}.md`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, n.text);
  }
  for (const image of vault.attachments) {
    const file = path.join(out, notePath.attachment(image));
    await mkdir(path.dirname(file), { recursive: true });
    await copyFile(path.join(ROOT, image), file);
  }
  const graph = path.join(out, '.obsidian', 'graph.json');
  await mkdir(path.dirname(graph), { recursive: true });
  const existing = await readFile(graph, 'utf8').catch(() => undefined);
  if (existing === undefined) await writeFile(graph, `${JSON.stringify(GRAPH, null, 2)}\n`);
  return vault.notes.length;
}
