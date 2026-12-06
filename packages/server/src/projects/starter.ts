// A new project folder, copied from the starter and given its name.
import { existsSync } from 'node:fs';
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MANIFEST_FILE } from '@trayful/formats';
import { ProjectLoadError } from '../play/tableFiles.js';
import { packagedVersion, resourceDir } from '../shipped/resources.js';

/** Where `trayful new` and `create_project` copy a fresh project from. */
export function starterDir(): string {
  return resourceDir('starter');
}

/** Where packaged Trayful releases are served from, file by file, for editor schema hints. */
const RELEASE_FILES = 'https://cdn.jsdelivr.net/npm/trayful';

/**
 * Where a YAML file in `dir` finds the JSON Schemas for editor hints: the published
 * release this copy of Trayful came from, or this repository's schemas.
 */
function schemaFolder(dir: string): string {
  const version = packagedVersion();
  if (version) return `${RELEASE_FILES}@${version}/resources/schemas`;
  return path.relative(dir, resourceDir('schemas')).split(path.sep).join('/');
}

/** Copies the starter project into `dir` and gives it a name. */
export async function createProjectFolder(dir: string, name: string): Promise<void> {
  if (existsSync(path.join(dir, MANIFEST_FILE))) {
    throw new ProjectLoadError(`There is already a project in the folder "${path.basename(dir)}".`);
  }
  const starter = starterDir();
  await cp(starter, dir, {
    recursive: true,
    // The starter's README describes the template, not the new game.
    filter: (src) => !['tables', 'README.md'].includes(path.basename(src)) || src === starter,
  });
  const files = (await readdir(dir, { recursive: true })).filter((f) => /\.ya?ml$/.test(f));
  for (const file of files) {
    const full = path.join(dir, file);
    let text = await readFile(full, 'utf8');
    text = text.replace(/\$schema=\S*\/schema\//, `$schema=${schemaFolder(path.dirname(full))}/`);
    if (file === MANIFEST_FILE) text = text.replace(/^name: .*$/m, `name: ${JSON.stringify(name)}`);
    await writeFile(full, text);
  }
}
