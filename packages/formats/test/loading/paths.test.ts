import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { formatDiagnostic } from '../../src/diagnostics.js';
import { loadProject } from '../../src/loading/load.js';
import { projectPath } from '../../src/loading/paths.js';

const LIBRARY = [
  'kind: library',
  'components:',
  '  - id: card',
  '    size: [63, 88]',
  '    is: piece',
  '    fields: { name: string }',
  '    face: { labels: [{ field: name }] }',
].join('\n');

/** What a file outside the project holds, which must never reach the loaded project. */
const SECRET = 'name\nTOP-SECRET\n';

let root: string;
let dir: string;

/**
 * A project in `<root>/game`, next to `<root>/outside` with a secret CSV and a library
 * in it. `game/linked` is a symbolic link to `outside`.
 */
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'trayful-paths-'));
  dir = path.join(root, 'game');
  await mkdir(path.join(root, 'outside'), { recursive: true });
  await mkdir(dir);
  await writeFile(path.join(root, 'outside', 'secret.csv'), SECRET);
  await writeFile(path.join(root, 'outside', 'lib.yaml'), LIBRARY);
  await writeFile(path.join(dir, 'lib.yaml'), LIBRARY);
  await symlink(path.join(root, 'outside'), path.join(dir, 'linked'));
});

/** Loads the project with this manifest's libraries and this inventory entry's CSV. */
async function load(libraries: string, csv: string) {
  await writeFile(
    path.join(dir, 'trayful.yaml'),
    `name: Test\nformat: trayful/2\nlibraries: ${libraries}\ninventory: inventory.yaml\n`,
  );
  await writeFile(
    path.join(dir, 'inventory.yaml'),
    `kind: inventory\ncomponents:\n  - component: card\n    from: ${JSON.stringify(csv)}\n`,
  );
  const result = await loadProject(dir);
  expect(JSON.stringify(result)).not.toContain('TOP-SECRET');
  return result.diagnostics.map((d) => formatDiagnostic(d));
}

describe('files a project names', () => {
  it('stay inside the project folder for CSV files', async () => {
    expect(await load('[lib.yaml]', '../outside/secret.csv')).toEqual([
      expect.stringMatching(
        /inventory\.yaml:\d+:\d+ +error +Give a path inside the project folder/,
      ),
    ]);
    expect(await load('[lib.yaml]', path.join(root, 'outside', 'secret.csv'))).toEqual([
      expect.stringMatching(/Give a path inside the project folder/),
    ]);
    // A link inside the project that leads out is caught once followed.
    expect(await load('[lib.yaml]', 'linked/secret.csv')).toEqual([
      expect.stringMatching(/"linked\/secret\.csv" is outside the project folder/),
    ]);
  });

  it('stay inside the project folder for libraries, also through globs', async () => {
    expect(await load('[lib.yaml, ../outside/lib.yaml]', 'data.csv')).toContainEqual(
      expect.stringMatching(/trayful\.yaml:\d+:\d+ +error +Give a path inside the project folder/),
    );
    expect(await load('[lib.yaml, "linked/*.yaml"]', 'data.csv')).toContainEqual(
      expect.stringMatching(/"linked\/\*\.yaml" is outside the project folder/),
    );
  });
});

describe('projectPath', () => {
  it('gives the full path of a file inside the folder, and nothing for one outside', () => {
    expect(projectPath(dir, 'data/cards.csv')).toBe(path.join(dir, 'data', 'cards.csv'));
    expect(projectPath(dir, '../outside/secret.csv')).toBeUndefined();
    expect(projectPath(dir, path.join(root, 'outside', 'secret.csv'))).toBeUndefined();
    expect(projectPath(dir, 'linked/secret.csv')).toBeUndefined();
    expect(projectPath(dir, '.')).toBeUndefined();
  });
});
