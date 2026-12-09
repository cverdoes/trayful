// The shipped documentation as HTML for the docs page: headings get the ids GitHub
// gives them, so `#anchors` in links land, and links to other pages stay on this page.
import { Marked, type Tokens } from 'marked';

/** A heading's anchor, as GitHub makes it: lower case, spaces to dashes, punctuation dropped. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');
}

/**
 * Where a link in the page at `from` goes: another page of the docs opens on the docs
 * page, an anchor stays on this one, and anything else is left as it is.
 */
export function docLink(href: string, from: string): string {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
  if (scheme) return ['http', 'https', 'mailto'].includes(scheme) ? href : '#';
  if (href.startsWith('#') || href.startsWith('/')) return href;
  const [file = '', anchor] = href.split('#');
  if (!file.endsWith('.md')) return href;
  const parts = from.split('/').slice(0, -1);
  for (const part of file.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return `?docs=${parts.join('/')}${anchor ? `#${anchor}` : ''}`;
}

/** A page of the docs, at `file` (such as `howto/design-components.md`), as HTML. */
export function docHtml(markdown: string, file: string): string {
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }: Tokens.Heading) {
        const text = this.parser.parseInline(tokens);
        const plain = tokens.map((t) => t.raw).join('');
        return `<h${depth} id="${slug(plain.replace(/`/g, ''))}">${text}</h${depth}>\n`;
      },
      // The docs use raw HTML only for anchors, `<a id="…"></a>` (each tag comes on its
      // own); anything else shows as text.
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return /^(<a id="[\w-]+">|<\/a>)\s*$/.test(text) ? text : escapeAttribute(text);
      },
      link({ href, title, tokens }: Tokens.Link) {
        const to = docLink(href, file);
        const away = /^https?:/i.test(to) ? ' target="_blank" rel="noreferrer"' : '';
        const titled = title ? ` title="${escapeAttribute(title)}"` : '';
        return `<a href="${escapeAttribute(to)}"${titled}${away}>${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  return marked.parse(markdown, { async: false });
}

/** Text made safe to put in HTML, in an attribute or between tags. */
export function escapeAttribute(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
