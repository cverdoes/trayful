import { describe, expect, it } from 'vitest';
import { rulesHtml, rulesImage, rulesLink } from '../../src/rules/markdown';

const from = { project: 'harvest-moon', version: 3, file: 'rules/aid.md' };

describe('rulesHtml', () => {
  it('renders Markdown, with headings the page can link to', () => {
    const html = rulesHtml(
      '# Turn summary\n\nDo **one**:\n\n1. Work\n2. [Rest](#end-of-turn)',
      from,
    );
    expect(html).toContain('<h1 id="rule-turn-summary">Turn summary</h1>');
    expect(html).toContain('<strong>one</strong>');
    expect(html).toContain('<a href="#rule-end-of-turn">Rest</a>');
  });

  it('shows raw HTML as text, so nothing in it runs', () => {
    const html = rulesHtml('<script>alert(1)</script>\n\nHi <img src=x onerror=alert(1)>', from);
    expect(html).not.toMatch(/<script|<img/);
    expect(html).toContain('&lt;script&gt;');
  });

  it('opens web links in a new tab and drops links that go anywhere else', () => {
    const html = rulesHtml(
      '[BGG](https://boardgamegeek.com) [x](javascript:alert(1)) [y](other.md)',
      from,
    );
    expect(html).toContain(
      '<a href="https://boardgamegeek.com" target="_blank" rel="noreferrer">BGG</a>',
    );
    expect(html).not.toContain('javascript');
    expect(html).not.toContain('other.md');
  });

  it("shows images from the project's folder only", () => {
    const html = rulesHtml(
      '![Board](../assets/board.svg) ![Track](https://example.com/t.png)',
      from,
    );
    expect(html).toContain(
      '<img src="/project-files/harvest-moon/assets/board.svg?v=3" alt="Board"',
    );
    expect(html).not.toContain('example.com');
    expect(html).toContain('Track');
  });
});

describe('rulesLink', () => {
  it('keeps web and mail links, and points anchors at the rules headings', () => {
    expect(rulesLink('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(rulesLink('#Scoring')).toBe('#rule-scoring');
    expect(rulesLink('data:text/html,hi')).toBeUndefined();
  });
});

describe('rulesImage', () => {
  it('resolves a path from the rules file, and refuses one that leaves the project', () => {
    expect(rulesImage('./art/a.png', 'rules/aid.md')).toBe('rules/art/a.png');
    expect(rulesImage('../../secret.png', 'rules/aid.md')).toBeUndefined();
    expect(rulesImage('/etc/a.png', 'rules/aid.md')).toBeUndefined();
    expect(rulesImage('..', 'rules/aid.md')).toBeUndefined();
  });
});
