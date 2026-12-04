// Which of a project's files define it, and a fingerprint of them.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Path parts whose files do not affect the project definition: saved tables, playtest
 * logs, installed dependencies, and anything whose name starts with a dot. That covers
 * folders such as `.git` and `.vscode` and files such as `.DS_Store`, which tools
 * write on their own.
 */
const NOT_DEFINITION = /(?:^|[\\/])(?:tables|playtests|node_modules|\.[^\\/]*)(?:[\\/]|$)/;

/** Whether a file, by its path in the project, has no part in what the project defines. */
function notDefinition(file: string): boolean {
  return NOT_DEFINITION.test(file);
}

/** Whether a change to `file` can be skipped. `.tmp` files are editors' half-written saves. */
export function unwatched(file: string): boolean {
  return notDefinition(file) || file.endsWith('.tmp');
}

/**
 * A SHA-256 over the paths and contents of the files that define a project, so two
 * moments with the same fingerprint had the same components, images included.
 */
export async function projectFingerprint(dir: string): Promise<string> {
  const hash = createHash('sha256');
  // By code point, so the order is the same on every computer.
  for (const file of (await definitionFiles(dir)).sort((a, b) => Number(a > b) - Number(a < b))) {
    hash.update(`${file}\0`);
    hash.update(
      createHash('sha256')
        .update(await readFile(path.join(dir, file)))
        .digest(),
    );
  }
  return hash.digest('hex');
}

/** The files that define a project, by path in it with `/` between folders. */
async function definitionFiles(dir: string, folder = ''): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(path.join(dir, folder), { withFileTypes: true })) {
    const file = folder ? `${folder}/${entry.name}` : entry.name;
    // Skipping whole folders keeps `.git` and `node_modules` from being read at all.
    if (notDefinition(file)) continue;
    if (entry.isDirectory()) files.push(...(await definitionFiles(dir, file)));
    else if (entry.isFile()) files.push(file);
  }
  return files;
}
