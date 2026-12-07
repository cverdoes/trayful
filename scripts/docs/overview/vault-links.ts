/**
 * Where each note of the Obsidian vault lives, and the wikilinks between them. The
 * symbol links of the pages in `architecture/` (`[[core:TableState]]`) and relative
 * Markdown links between pages both become Obsidian links to a note, or to a heading in
 * one.
 */
import path from 'node:path';
import { KEY_TYPES } from './config.js';
import { addModuleNames, LINK, parseLink } from './links.js';
import type { Concept, DocPage, Model, Variant } from './model.js';

/** Characters Obsidian does not allow in a note's name. */
export function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, '-').trim();
}

/** The folders of the user docs in the vault, by section of `docs/`. */
const DOC_FOLDERS = { guide: 'User guide', howto: 'HOWTO', reference: 'Format reference' };

const CONCEPT_FOLDERS = {
  onboarding: 'Start here',
  contributing: 'Contributing',
  interaction: 'Interactions',
  concept: 'Concepts',
};

/** Where each note lives in the vault, without `.md`. */
export const notePath = {
  home: () => 'Home',
  index: (folder: string) => `${folder}/${folder}`,
  pkg: (name: string) => `Packages/${name}`,
  module: (id: string) => `Modules/${id}`,
  command: (tag: string) => `Commands/${tag}`,
  message: (side: 'client' | 'server', tag: string) => `Messages/${side}/${tag}`,
  tool: (name: string) => `MCP tools/${name}`,
  /** `GET /api/tray/:id` → `Routes/GET api-tray-{id}`. */
  route: (method: string, route: string) =>
    `Routes/${method} ${
      safeName(
        route
          .slice(1)
          .replace(/:(\w+)/g, '{$1}')
          .replaceAll('/', '-')
          .replaceAll('*', 'rest'),
      ) || 'root'
    }`,
  cli: (name: string) => `CLI/trayful ${name}`,
  library: (name: string) => `Libraries/${safeName(name.replaceAll('/', '-'))}`,
  concept: (concept: Pick<Concept, 'slug' | 'kind' | 'title'>) =>
    concept.slug === 'index'
      ? notePath.home()
      : `${CONCEPT_FOLDERS[concept.kind]}/${safeName(concept.title)}`,
  doc: (page: Pick<DocPage, 'section' | 'title'>) =>
    `${DOC_FOLDERS[page.section]}/${safeName(page.title)}`,
  decision: (number: number, title: string) =>
    `Decisions/${String(number).padStart(2, '0')} ${safeName(title)}`,
  term: (word: string) => `Glossary/${safeName(word)}`,
  /** A picture, kept under its repository path; Obsidian hides folders that start with a dot. */
  attachment: (file: string) => `Attachments/${file.replace(/^\./, '')}`,
};

/** A note, or a heading in one, and the words a link to it shows by default. */
export interface Target {
  note: string;
  heading?: string;
  label: string;
}

/** `[[note#heading|label]]`; inside a Markdown table the bar must be written `\|`. */
export function wikilink(target: Target, label = target.label, inTable = false): string {
  const to = target.heading ? `${target.note}#${target.heading}` : target.note;
  const bar = inTable ? '\\|' : '|';
  return label === to ? `[[${to}]]` : `[[${to}${bar}${label}]]`;
}

export type VaultRegistry = Map<string, Target>;

function variantsOf(model: Model, name: string): Variant[] {
  const decl = model.modules
    .filter((m) => m.pkg === 'core')
    .flatMap((m) => m.decls)
    .find((d) => d.name === name && d.variants);
  return decl?.variants ?? [];
}

function addCode(registry: VaultRegistry, model: Model): void {
  for (const pkg of model.packages) {
    registry.set(pkg.name, { note: notePath.pkg(pkg.name), label: pkg.npmName });
  }
  for (const m of model.modules) {
    const note = notePath.module(m.id);
    addModuleNames(registry, m, (d) =>
      d ? { note, heading: d.name, label: d.name } : { note, label: m.id },
    );
  }
}

function addSurfaces(registry: VaultRegistry, model: Model): void {
  for (const v of variantsOf(model, 'Command')) {
    registry.set(`command:${v.tag}`, { note: notePath.command(v.tag), label: v.tag });
  }
  for (const [side, name] of [
    ['client', 'ClientMessage'],
    ['server', 'ServerMessage'],
  ] as const) {
    for (const v of variantsOf(model, name)) {
      registry.set(`message:${v.tag}`, { note: notePath.message(side, v.tag), label: v.tag });
    }
  }
  for (const tool of model.tools) {
    registry.set(`mcp:${tool.name}`, { note: notePath.tool(tool.name), label: tool.name });
  }
  for (const r of model.routes) {
    const label = `${r.method} ${r.path}`;
    registry.set(`route:${label}`, { note: notePath.route(r.method, r.path), label });
  }
  for (const c of model.cli) {
    registry.set(`trayful:${c.name}`, { note: notePath.cli(c.name), label: `trayful ${c.name}` });
  }
  for (const library of model.libraries) {
    registry.set(`npm:${library.name}`, {
      note: notePath.library(library.name),
      label: library.name,
    });
  }
}

function addPages(registry: VaultRegistry, model: Model): void {
  for (const page of model.docs.filter((d) => d.section === 'reference')) {
    const slug = page.path.slice('reference/'.length).replace(/\.md$/, '');
    registry.set(`format:${slug}`, { note: notePath.doc(page), label: page.title });
  }
  for (const concept of model.concepts) {
    registry.set(`concept:${concept.slug}`, {
      note: notePath.concept(concept),
      label: concept.title,
    });
  }
}

/** Every name a page in `architecture/` may link to, as the same keys the overview uses. */
export function buildVaultRegistry(model: Model): VaultRegistry {
  const registry: VaultRegistry = new Map();
  addCode(registry, model);
  addSurfaces(registry, model);
  addPages(registry, model);
  return registry;
}

/** The key types, the ones most of the code is about, as links into their modules. */
export function keyTypeTargets(registry: VaultRegistry): Target[] {
  return KEY_TYPES.flatMap((key) => registry.get(key) ?? []);
}

/** Turns `[[core:TableState]]` into an Obsidian link; an unknown name stays as code. */
export function resolveSymbolLinks(markdown: string, registry: VaultRegistry): string {
  return markdown.replace(LINK, (whole, inside: string) => {
    const { name, label } = parseLink(inside);
    const target = registry.get(name);
    if (!target) return `\`${name}\``;
    return wikilink(target, label ?? target.label, inside.includes('\\|'));
  });
}

/** A page of Markdown somewhere in the repository that has a note of its own. */
export interface RepoPage {
  file: string;
  note: string;
  markdown: string;
}

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces as dashes. */
function headingSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-');
}

/** The heading of a page that a `#slug` names, as Obsidian links to it. */
export function headingFor(markdown: string, slug: string): string | undefined {
  for (const match of markdown.matchAll(/^#{1,6} (.+)$/gm)) {
    const text = match[1]!.trim();
    if (headingSlug(text) === slug) return text.replace(/[#^[\]|]/g, ' ').trim();
  }
  return undefined;
}

/** Where a relative link from a repository file goes: its path from the root, and its anchor. */
export function repoTarget(from: string, href: string): { file: string; hash: string } | undefined {
  if (/^([a-z]+:|#)/.test(href)) return undefined;
  const [target = '', hash = ''] = href.split('#');
  const file = path.posix.normalize(path.posix.join(path.posix.dirname(from), target));
  return { file: file.replace(/\/$/, ''), hash };
}
