import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { libraryFiles } from '../../src/projects/authoring.js';
import { saveTypeText, typeText } from '../../src/projects/typeText.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

let workspace: Workspace | undefined;
afterEach(async () => {
  await workspace?.close();
  workspace = undefined;
});

const PIECES = path.join('library', 'pieces.yaml');

/** Harvest Moon with comments above and inside two of its pieces. */
async function open() {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-text-')), 'game');
  await cp(examplePath('harvest-moon'), dir, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'tables',
  });
  const file = path.join(dir, PIECES);
  const original = await readFile(file, 'utf8');
  await writeFile(
    file,
    original
      .replace('  - id: main-board\n', '  # The board everything sits on\n  - id: main-board\n')
      .replace(
        '  - id: worker\n    size: 16\n',
        '  # Little people\n  - id: worker\n    size: 16 # mm\n',
      ),
  );
  workspace = await Workspace.open(dir, { watch: false });
  return { ws: workspace, id: workspace.active.projectId, file };
}

describe('a type as text', () => {
  it('is the part of its file that holds it, with the comments above and inside it', async () => {
    const { ws, id } = await open();
    const worker = await typeText(ws, id, 'worker');
    expect(worker.file).toBe('library/pieces.yaml');
    expect(worker.text).toMatch(/^# Little people\nid: worker\nsize: 16 # mm\nis: piece\n/);
    expect(worker.baseHash).toBe((await libraryFiles(ws, id)).files['library/pieces.yaml']);
    const board = await typeText(ws, id, 'main-board');
    expect(board.text).toMatch(/^# The board everything sits on\nid: main-board\n/);
  });

  it('saves back in its place, with its comments, and leaves the rest of the file alone', async () => {
    const { ws, id, file } = await open();
    const { text, baseHash } = await typeText(ws, id, 'worker');
    const before = await readFile(file, 'utf8');
    const edited = text
      .replace('# Little people', '# Little people, two colours')
      .replace('size: 16 # mm', 'size: 18 # a bit bigger');
    await saveTypeText(ws, id, 'worker', { text: edited, baseHash });
    const after = await readFile(file, 'utf8');
    expect(after).toContain(
      '  # Little people, two colours\n  - id: worker\n    size: 18 # a bit bigger\n',
    );
    expect(ws.project(id).types.worker?.size).toBe(18);
    const rest = (s: string) => s.slice(s.indexOf('  - id: score-marker'));
    expect(rest(after)).toBe(rest(before));
    expect(after.slice(0, before.indexOf('  # Little people'))).toBe(
      before.slice(0, before.indexOf('  # Little people')),
    );
  });

  it('keeps the comment above the first type in a file', async () => {
    const { ws, id, file } = await open();
    const { text } = await typeText(ws, id, 'main-board');
    await saveTypeText(ws, id, 'main-board', { text: text.replace('sits on', 'lies on') });
    expect(await readFile(file, 'utf8')).toContain(
      'components:\n  # The board everything lies on\n  - id: main-board\n',
    );
  });

  it('refuses text that does not parse, is not a valid type, or is another type', async () => {
    const { ws, id } = await open();
    const { text } = await typeText(ws, id, 'worker');
    const save = (t: string) => saveTypeText(ws, id, 'worker', { text: t });
    await expect(save('id: worker\n  size: [1, 2')).rejects.toThrow(/line|Line/);
    await expect(save(text.replace('size: 16', 'size: big'))).rejects.toThrow('Invalid component');
    await expect(save(text.replace('id: worker', 'id: farmer'))).rejects.toThrow('not "worker"');
    await expect(typeText(ws, id, 'nobody')).rejects.toThrow('no component "nobody"');
  });

  it('refuses a save made against an older version of the file', async () => {
    const { ws, id } = await open();
    const { text, baseHash } = await typeText(ws, id, 'worker');
    await saveTypeText(ws, id, 'worker', { text: text.replace('16', '17'), baseHash });
    await expect(
      saveTypeText(ws, id, 'worker', { text: text.replace('16', '15'), baseHash }),
    ).rejects.toThrow('changed since');
  });

  it('refuses when the file on disk no longer has the type where the project last saw it', async () => {
    const { ws, id, file } = await open();
    const { text } = await typeText(ws, id, 'worker');
    const original = await readFile(file, 'utf8');
    await writeFile(
      file,
      original.replace('  # Little people\n  - id: worker\n', '  - id: farmer\n'),
    );
    await expect(saveTypeText(ws, id, 'worker', { text })).rejects.toThrow('changed on disk');
    expect(await readFile(file, 'utf8')).not.toContain('id: worker');
  });
});
