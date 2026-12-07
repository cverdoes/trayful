/**
 * Folds the changelog entries waiting in `changes/` into the `## Unreleased` section
 * of CHANGELOG.md, and deletes their files. Each pull request that changes what users
 * get adds a file of its own there instead of editing CHANGELOG.md, so two pull
 * requests never conflict over the same lines. The release pull request runs this.
 */
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const CHANGES = path.join(root, 'changes');
const CHANGELOG = path.join(root, 'CHANGELOG.md');
const UNRELEASED = '## Unreleased';

/**
 * The changelog with `entries` (each a file's text, one or more lines starting `- `)
 * at the top of `## Unreleased`, in the order given. Starts the section above the
 * first version's when there is none.
 */
export function foldChanges(changelog: string, entries: readonly string[]): string {
  const lines = entries.map((entry) => entry.trim()).filter(Boolean);
  if (lines.length === 0) return changelog;
  const added = `${lines.join('\n')}\n`;
  const at = changelog.indexOf(`${UNRELEASED}\n`);
  if (at !== -1) {
    const start = at + UNRELEASED.length + 1;
    const blank = changelog.startsWith('\n', start) ? 1 : 0;
    return changelog.slice(0, start + blank) + added + changelog.slice(start + blank);
  }
  const version = changelog.search(/^## /m);
  const before = version === -1 ? `${changelog.trimEnd()}\n\n` : changelog.slice(0, version);
  const after = version === -1 ? '' : `\n${changelog.slice(version)}`;
  return `${before}${UNRELEASED}\n\n${added}${after}`;
}

/** The entry files waiting in `changes/`, by name; the folder's README is not one. */
export async function entryFiles(): Promise<string[]> {
  const names = await readdir(CHANGES);
  return names
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .toSorted((a, b) => a.localeCompare(b, 'en'));
}

async function main() {
  const files = await entryFiles();
  const entries = await Promise.all(files.map((f) => readFile(path.join(CHANGES, f), 'utf8')));
  await writeFile(CHANGELOG, foldChanges(await readFile(CHANGELOG, 'utf8'), entries));
  for (const file of files) await rm(path.join(CHANGES, file));
  console.log(
    files.length
      ? `Folded ${files.length} entries into CHANGELOG.md: ${files.join(', ')}.`
      : 'No entries in changes/.',
  );
}

// Run only as a script, so tests can import the function above.
if (path.resolve(process.argv[1] ?? '') === import.meta.filename) await main();
