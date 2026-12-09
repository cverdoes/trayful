// A project's rules and player aids as HTML. The Markdown comes from whoever made the
// project, which on a shared Trayful is someone else, so nothing in it can run or reach
// out: raw HTML shows as text, links go only to web pages and headings, and images only
// come from the project's own folder.
import { Marked, type Tokens } from 'marked';
import { escapeAttribute, slug } from '../docs/markdown';
import { projectFileUrl } from '../render/images';

/** The project the Markdown belongs to, whose folder its images come from. */
interface From {
  project: string;
  version: number;
  /** The rules file, such as `rules/turn-summary.md`, that relative image paths start from. */
  file: string;
}

/** The id a heading gets, kept apart from the ids of the page around it. */
export const headingId = (text: string) => `rule-${slug(text)}`;

/** Where a link goes: a web page or email as it is, a heading on this page, or nowhere. */
export function rulesLink(href: string): string | undefined {
  if (href.startsWith('#')) return `#${headingId(href.slice(1))}`;
  return /^(https?|mailto):/i.test(href) ? href : undefined;
}

/**
 * The project file an image path names, from the rules file's folder: `../assets/a.png`
 * in `rules/aid.md` is `assets/a.png`. None for a web address, or a path that leaves
 * the project folder.
 */
export function rulesImage(src: string, file: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:|^\/|^\\/i.test(src)) return undefined;
  const parts = file.split('/').slice(0, -1);
  for (const part of src.split(/[\\/]/)) {
    if (part === '..') {
      if (!parts.length) return undefined;
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/') || undefined;
}

/** A rules document as HTML that is safe to put in the page. */
export function rulesHtml(markdown: string, from: From): string {
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }: Tokens.Heading) {
        const plain = tokens
          .map((t) => t.raw)
          .join('')
          .replace(/`/g, '');
        return `<h${depth} id="${headingId(plain)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escapeAttribute(text);
      },
      link({ href, title, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens);
        const to = rulesLink(href);
        if (!to) return inner;
        const away = to.startsWith('#') ? '' : ' target="_blank" rel="noreferrer"';
        const titled = title ? ` title="${escapeAttribute(title)}"` : '';
        return `<a href="${escapeAttribute(to)}"${titled}${away}>${inner}</a>`;
      },
      image({ href, title, text }: Tokens.Image) {
        const file = rulesImage(href, from.file);
        if (!file) return escapeAttribute(text);
        const titled = title ? ` title="${escapeAttribute(title)}"` : '';
        const src = projectFileUrl(from, file);
        return `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(text)}"${titled} loading="lazy">`;
      },
    },
  });
  return marked.parse(markdown, { async: false });
}
