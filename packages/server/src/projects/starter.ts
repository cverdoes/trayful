// A new project folder, copied from the starter or empty, and given its name.
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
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

/** How a new project starts: from the starter, or with nothing in it. */
export interface NewProjectOptions {
  /** Start with no components, inventory or setups instead of the starter's. */
  empty?: boolean;
}

/** Copies the starter project into `dir`, or writes an empty one, and gives it a name. */
export async function createProjectFolder(
  dir: string,
  name: string,
  { empty = false }: NewProjectOptions = {},
): Promise<void> {
  if (existsSync(path.join(dir, MANIFEST_FILE))) {
    throw new ProjectLoadError(`There is already a project in the folder "${path.basename(dir)}".`);
  }
  if (empty) await writeEmptyProject(dir);
  else await copyStarter(dir);
  const files = (await readdir(dir, { recursive: true })).filter((f) => /\.ya?ml$/.test(f));
  for (const file of files) {
    const full = path.join(dir, file);
    let text = await readFile(full, 'utf8');
    text = text.replace(/\$schema=\S*\/schema\//, `$schema=${schemaFolder(path.dirname(full))}/`);
    if (file === MANIFEST_FILE) text = text.replace(/^name: .*$/m, `name: ${JSON.stringify(name)}`);
    await writeFile(full, text);
  }
}

async function copyStarter(dir: string): Promise<void> {
  const starter = starterDir();
  await cp(starter, dir, {
    recursive: true,
    // The starter's README describes the template, not the new game.
    filter: (src) => !['tables', 'README.md'].includes(path.basename(src)) || src === starter,
  });
}

/**
 * A project with nothing in it yet: a manifest, an empty library file for the first
 * components, and an empty inventory. The schema lines are filled in by the caller.
 */
const EMPTY_PROJECT: Record<string, string> = {
  [MANIFEST_FILE]: `# yaml-language-server: $schema=/schema/manifest.schema.json
name: New project
format: trayful/2
version: '0.1'
units: mm
libraries: [library/*.yaml]
inventory: inventory.yaml
`,
  'library/components.yaml': `# yaml-language-server: $schema=/schema/library.schema.json
kind: library
components: []
`,
  'inventory.yaml': `# yaml-language-server: $schema=/schema/inventory.schema.json
kind: inventory
components: []
`,
};

async function writeEmptyProject(dir: string): Promise<void> {
  for (const [file, text] of Object.entries(EMPTY_PROJECT)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), text);
  }
}
