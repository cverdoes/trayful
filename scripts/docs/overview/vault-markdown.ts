/**
 * Turns the repository's Markdown into vault Markdown: symbol links and relative links
 * between pages become wikilinks, pictures are embedded from the vault's attachments, and
 * links to any other file in the repository go to GitHub.
 */
import {
  headingFor,
  notePath,
  repoTarget,
  resolveSymbolLinks,
  wikilink,
  type RepoPage,
  type VaultRegistry,
} from './vault-links.js';

/** What converting a page needs to know about the rest of the vault. */
export interface Converter {
  registry: VaultRegistry;
  /** Pages that have a note of their own, by repository path. */
  pages: Map<string, RepoPage>;
  /** A repository file on GitHub, at the commit the vault was built from. */
  sourceUrl: (file: string) => string;
  /** Pictures the converted pages show, by repository path; filled in as pages are converted. */
  attachments: Set<string>;
}

/** A link or, with `!` in front, a picture: `[text](href)`. */
const MARKDOWN_LINK = /\[([^[\]]*)\]\(([^()\s]+)\)/g;

interface Link {
  text: string;
  href: string;
  inTable: boolean;
}

function pageAt(conv: Converter, file: string): RepoPage | undefined {
  return conv.pages.get(file) ?? conv.pages.get(`${file}/README.md`);
}

function convertLink(conv: Converter, from: string, { text, href, inTable }: Link): string {
  const found = repoTarget(from, href);
  if (!found) return `[${text}](${href})`;
  const page = pageAt(conv, found.file);
  if (!page) {
    const hash = found.hash ? `#${found.hash}` : '';
    return `[${text}](${conv.sourceUrl(found.file)}${hash})`;
  }
  const heading = found.hash ? headingFor(page.markdown, found.hash) : undefined;
  return wikilink({ note: page.note, heading, label: text }, text, inTable);
}

function convertImage(conv: Converter, from: string, alt: string, src: string): string {
  const found = repoTarget(from, src);
  if (!found) return `![${alt}](${src})`;
  conv.attachments.add(found.file);
  return `![[${notePath.attachment(found.file)}|${alt.replaceAll('|', '/')}]]`;
}

function convertLine(conv: Converter, from: string, line: string): string {
  const inTable = line.trimStart().startsWith('|');
  let out = '';
  let last = 0;
  for (const match of line.matchAll(MARKDOWN_LINK)) {
    const [whole, text = '', href = ''] = match;
    const image = line[match.index - 1] === '!';
    out += line.slice(last, image ? match.index - 1 : match.index);
    out += image
      ? convertImage(conv, from, text, href)
      : convertLink(conv, from, { text, href, inTable });
    last = match.index + whole.length;
  }
  return out + line.slice(last);
}

/** Converts a page from the repository file `from`, leaving fenced code blocks as they are. */
export function convertMarkdown(conv: Converter, from: string, markdown: string): string {
  let inCode = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (line.trimStart().startsWith('```')) inCode = !inCode;
      if (inCode || line.trimStart().startsWith('```')) return line;
      return convertLine(conv, from, resolveSymbolLinks(line, conv.registry));
    })
    .join('\n');
}

/** A YAML value Obsidian reads: JSON is YAML. */
function yamlValue(value: string | number | string[]): string {
  return Array.isArray(value)
    ? `[${value.map((v) => JSON.stringify(v)).join(', ')}]`
    : JSON.stringify(value);
}

/** One note of the vault: where it lives, without `.md`, and its text. */
export interface Note {
  path: string;
  text: string;
}

/** A note with a properties block, so graph filters and Dataview queries can find it. */
export function note(
  where: string,
  properties: Record<string, string | number | string[] | undefined>,
  body: string,
): Note {
  const lines = Object.entries(properties).flatMap(([key, value]) =>
    value === undefined ? [] : [`${key}: ${yamlValue(value)}`],
  );
  return { path: where, text: `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n` };
}

/** Text for one cell of a Markdown table. */
export function cell(text: string | undefined): string {
  return (text ?? '').replaceAll('\n', ' ').replaceAll('|', '\\|');
}

/** A bulleted list, or a line saying there is nothing. */
export function list(items: string[], none = '_None._'): string {
  return items.length > 0 ? items.map((item) => `- ${item}`).join('\n') : none;
}
