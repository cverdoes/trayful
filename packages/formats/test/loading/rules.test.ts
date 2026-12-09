import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadProject } from '../../src/loading/load.js';
import { rulesTitle } from '../../src/project/rules.js';
import { examplePath } from '../paths.js';

/** A copy of Harvest Moon with a line added to its manifest, and files added or changed. */
async function harvestMoon(manifestLine = '', files: Record<string, string> = {}) {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-rules-')), 'game');
  await cp(examplePath('harvest-moon'), dir, { recursive: true });
  const manifest = path.join(dir, 'trayful.yaml');
  await writeFile(manifest, `${await readFile(manifest, 'utf8')}${manifestLine}\n`);
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(dir, file), text);
  return loadProject(dir);
}

describe('rules', () => {
  it('loads the Markdown files in rules/ by file name, titled by their first heading', async () => {
    const { project } = await harvestMoon();
    expect(project?.rules.map(({ file, title }) => ({ file, title }))).toEqual([
      { file: 'rules/rules.md', title: 'Harvest Moon rules' },
      { file: 'rules/turn-summary.md', title: 'Turn summary' },
    ]);
    expect(project?.rules[1]?.text).toMatch(/^# Turn summary\n/);
  });

  it('loads the files the manifest lists, in its order', async () => {
    const { project } = await harvestMoon('rules: [rules/turn-summary.md, rules/*.md]');
    expect(project?.rules.map((r) => r.file)).toEqual(['rules/turn-summary.md', 'rules/rules.md']);
  });

  it('warns about a listed file that is not Markdown, and still loads', async () => {
    const { project, diagnostics } = await harvestMoon('rules: [rules/*.md, notes.txt]', {
      'notes.txt': 'Not Markdown',
    });
    expect(project?.rules).toHaveLength(2);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ severity: 'warning', file: 'notes.txt' }),
    );
  });

  it('reports a listed file that is not there, as for setups', async () => {
    const { project, diagnostics } = await harvestMoon('rules: [gone.md]');
    expect(project).toBeUndefined();
    expect(diagnostics.map((d) => d.message)).toContain('No files match "gone.md".');
  });

  it('has none when there is no rules folder', async () => {
    const { project } = await loadProject(examplePath('piecepack'));
    expect(project?.rules).toEqual([]);
  });
});

describe('rulesTitle', () => {
  it('is the first level-one heading', () => {
    expect(rulesTitle('Intro\n## Not this\n  #   Scoring aid  \n# Later', 'rules/a.md')).toBe(
      'Scoring aid',
    );
  });

  it('is the file name without .md when there is no heading', () => {
    expect(rulesTitle('##Not a heading\n#', 'rules/player-aid.md')).toBe('player-aid');
  });
});
