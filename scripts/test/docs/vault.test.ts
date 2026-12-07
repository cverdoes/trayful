import { describe, expect, it } from 'vitest';
import { buildRegistry } from '../../docs/overview/links.js';
import { buildModel } from '../../docs/overview/site.js';
import { buildVault, checkVault, readRootPages } from '../../docs/overview/vault.js';
import {
  buildVaultRegistry,
  headingFor,
  notePath,
  resolveSymbolLinks,
  safeName,
  type VaultRegistry,
} from '../../docs/overview/vault-links.js';
import { convertMarkdown, note, type Converter } from '../../docs/overview/vault-markdown.js';
import { glossaryRows, splitDecisions } from '../../docs/overview/vault-pages.js';

function converter(): Converter {
  const registry: VaultRegistry = new Map([
    [
      'core:TableState',
      { note: 'Modules/core/table/state.ts', heading: 'TableState', label: 'TableState' },
    ],
  ]);
  const pages = new Map([
    [
      'architecture/develop.md',
      {
        file: 'architecture/develop.md',
        note: 'Contributing/Develop Trayful',
        markdown: '# Develop\n\n## This site\n',
      },
    ],
  ]);
  return {
    registry,
    pages,
    sourceUrl: (file) => `https://example.com/${file}`,
    attachments: new Set(),
  };
}

describe('note names', () => {
  it('leaves out what Obsidian does not allow in a name', () => {
    expect(safeName('a/b: c?')).toBe('a-b- c-');
  });

  it('names a route by its method and path', () => {
    expect(notePath.route('GET', '/api/tray/:id')).toBe('Routes/GET api-tray-{id}');
    expect(notePath.route('GET', '/project-files/:project/*')).toBe(
      'Routes/GET project-files-{project}-rest',
    );
    expect(notePath.route('GET', '/')).toBe('Routes/GET root');
  });

  it('keeps pictures out of hidden folders', () => {
    expect(notePath.attachment('.github/readme/table.png')).toBe(
      'Attachments/github/readme/table.png',
    );
  });
});

describe('converting Markdown', () => {
  it('turns symbol links into wikilinks, with an escaped bar inside a table', () => {
    const conv = converter();
    expect(resolveSymbolLinks('See [[core:TableState]].', conv.registry)).toBe(
      'See [[Modules/core/table/state.ts#TableState|TableState]].',
    );
    expect(resolveSymbolLinks('| [[core:TableState\\|the state]] |', conv.registry)).toBe(
      '| [[Modules/core/table/state.ts#TableState\\|the state]] |',
    );
    expect(resolveSymbolLinks('[[core:Gone]]', conv.registry)).toBe('`core:Gone`');
  });

  it('links pages with a note to it, and anything else in the repository to GitHub', () => {
    const conv = converter();
    const text = 'Read [the site](develop.md#this-site) and [REVIEW](../REVIEW.md).';
    expect(convertMarkdown(conv, 'architecture/how-we-work.md', text)).toBe(
      'Read [[Contributing/Develop Trayful#This site|the site]] and [REVIEW](https://example.com/REVIEW.md).',
    );
  });

  it('embeds pictures from the attachments and leaves code blocks alone', () => {
    const conv = converter();
    const text = '![A table](../../.github/readme/table.png)\n\n```md\n[x](develop.md)\n```';
    expect(convertMarkdown(conv, 'docs/guide/playing.md', text)).toBe(
      '![[Attachments/github/readme/table.png|A table]]\n\n```md\n[x](develop.md)\n```',
    );
    expect([...conv.attachments]).toEqual(['.github/readme/table.png']);
  });

  it('finds the heading an anchor names', () => {
    expect(headingFor('## What `trayful/server` promises', 'what-trayfulserver-promises')).toBe(
      'What `trayful/server` promises',
    );
    expect(headingFor('## Other', 'missing')).toBeUndefined();
  });
});

describe('splitting pages', () => {
  it('splits the decisions into numbered sections', () => {
    const { intro, sections } = splitDecisions(
      'Intro.\n\n## 1. First\n\nWhy.\n\n## 2. Second\n\nBecause.\n',
    );
    expect(intro.trim()).toBe('Intro.');
    expect(sections).toEqual([
      { number: 1, title: 'First', body: 'Why.' },
      { number: 2, title: 'Second', body: 'Because.' },
    ]);
  });

  it('reads the glossary table, keeping escaped bars inside a cell', () => {
    const table =
      '| Word | Meaning | Code |\n| --- | --- | --- |\n| Table | One game | [[core:TableState\\|state]] |\n';
    expect(glossaryRows(table)).toEqual([['Table', 'One game', '[[core:TableState\\|state]]']]);
  });
});

describe('checking the vault', () => {
  it('reports links to notes and headings that do not exist', () => {
    const notes = [
      note('Home', {}, '[[Modules/a.ts#Missing|a]] [[Nowhere]] [[Modules/a.ts#Real]]'),
      note('Modules/a.ts', {}, '## Real'),
    ];
    expect(checkVault({ notes, attachments: [] })).toEqual([
      'Home: no heading Missing in Modules/a.ts',
      'Home: no note Nowhere',
    ]);
  });

  it('builds the whole repository without a broken link', async () => {
    const model = await buildModel();
    const vault = buildVault(model, await readRootPages());
    expect(checkVault(vault)).toEqual([]);
    const vaultKeys = new Set(buildVaultRegistry(model).keys());
    expect([...buildRegistry(model).keys()].filter((key) => !vaultKeys.has(key))).toEqual([]);
  }, 60_000);
});
