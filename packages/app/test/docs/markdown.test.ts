import { describe, expect, it } from 'vitest';
import { docHtml, docLink, slug } from '../../src/docs/markdown';

describe('slug', () => {
  it('makes the anchors GitHub makes', () => {
    expect(slug('Fields: what changes from card to card')).toBe(
      'fields-what-changes-from-card-to-card',
    );
    expect(slug('What it is and what it does')).toBe('what-it-is-and-what-it-does');
  });
});

describe('docLink', () => {
  it('keeps another page of the docs on the docs page, anchor and all', () => {
    expect(
      docLink('../reference/players-and-hands.md#player-kits', 'howto/design-components.md'),
    ).toBe('?docs=reference/players-and-hands.md#player-kits');
    expect(docLink('playing.md', 'guide/README.md')).toBe('?docs=guide/playing.md');
  });

  it('leaves anchors and web links, and drops other schemes', () => {
    expect(docLink('#undo', 'guide/playing.md')).toBe('#undo');
    expect(docLink('https://example.com/x.md', 'guide/playing.md')).toBe(
      'https://example.com/x.md',
    );
    expect(docLink('javascript:alert(1)', 'guide/playing.md')).toBe('#');
  });
});

describe('docHtml', () => {
  it('gives headings their anchors and opens web links in a new tab', () => {
    const html = docHtml(
      '## Drop areas for boards\n\nSee [the site](https://example.com).',
      'howto/x.md',
    );
    expect(html).toContain('<h2 id="drop-areas-for-boards">Drop areas for boards</h2>');
    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noreferrer">');
  });

  it('lets through no raw HTML but anchors', () => {
    expect(docHtml('<a id="label-font"></a>\n\ntext', 'reference/x.md')).toContain(
      '<a id="label-font"></a>',
    );
    const html = docHtml('<img src=x onerror="alert(1)">\n\ntext', 'reference/x.md');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
