import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fileText, projectFiles, saveFileText } from '../../src/projects/projectFiles.js';
import { addRules, deleteRules } from '../../src/projects/rulesFiles.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

/** Harvest Moon in a temporary folder, with a line added to its manifest. */
async function open(manifestLine = ''): Promise<{ ws: Workspace; dir: string; id: string }> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-rules-')), 'game');
  await cp(examplePath('harvest-moon'), dir, { recursive: true });
  const manifest = path.join(dir, 'trayful.yaml');
  await writeFile(manifest, `${await readFile(manifest, 'utf8')}${manifestLine}\n`);
  workspace = await Workspace.open(dir, { watch: false });
  return { ws: workspace, dir, id: workspace.active.projectId };
}

const manifestOf = (dir: string) => readFile(path.join(dir, 'trayful.yaml'), 'utf8');

describe('rules files', () => {
  it('are project files the designer reads and saves as text, which need not be YAML', async () => {
    const { ws, id } = await open();
    expect(projectFiles(ws.project(id)).filter((f) => f.kind === 'rules')).toEqual([
      { file: 'rules/rules.md', kind: 'rules' },
      { file: 'rules/turn-summary.md', kind: 'rules' },
    ]);
    const { baseHash } = await fileText(ws, id, 'rules/turn-summary.md');
    const markdown = '# Turn summary\n\n: not: [valid YAML\n';
    await saveFileText(ws, id, 'rules/turn-summary.md', { text: markdown, baseHash });
    expect(ws.project(id).rules[1]?.text).toBe(markdown);
  });

  it('starts a document in rules/ with its title as the heading, without touching the manifest', async () => {
    const { ws, id, dir } = await open();
    const before = await manifestOf(dir);
    expect(await addRules(ws, id, 'Rules')).toEqual({ file: 'rules/rules-2.md' });
    expect(await readFile(path.join(dir, 'rules/rules-2.md'), 'utf8')).toBe('# Rules\n\n');
    expect(await manifestOf(dir)).toBe(before);
    await expect(addRules(ws, id, '  ')).rejects.toThrow(/title/);
  });

  it('adds a new document to, and takes a deleted one off, a list in the manifest', async () => {
    const { ws, id, dir } = await open('rules: [rules/rules.md]');
    const { file } = await addRules(ws, id, 'Scoring aid');
    expect(await manifestOf(dir)).toContain('rules: [rules/rules.md, rules/scoring-aid.md]');
    expect(ws.project(id).rules.map((r) => r.title)).toEqual(['Harvest Moon rules', 'Scoring aid']);
    expect(await deleteRules(ws, id, file)).toEqual({
      files: ['rules/scoring-aid.md', 'trayful.yaml'],
    });
    expect(await manifestOf(dir)).toContain('rules: [rules/rules.md]');
  });

  it('refuses to delete a file that is not one of the rules', async () => {
    const { ws, id } = await open();
    await expect(deleteRules(ws, id, 'trayful.yaml')).rejects.toThrow(
      /not one of the project's rules/,
    );
  });
});
