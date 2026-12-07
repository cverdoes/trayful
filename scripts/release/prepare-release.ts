/**
 * Prepares a release or prerelease on your own computer: sets the version in
 * packages/cli/package.json, folds `changes/` into CHANGELOG.md and names the section
 * after the version, then prints what users get and what to do next. It never commits,
 * tags or pushes: merging the release pull request to main is what publishes, because the
 * Release workflow then tags the merge commit itself. See architecture/releasing.md.
 *
 *   pnpm release:prepare next      # 0.6.0-next.2 -> 0.6.0-next.3 (from 0.5.0: 0.6.0-next.1)
 *   pnpm release:prepare release   # 0.6.0-next.3 -> 0.6.0
 *   pnpm release:prepare minor     # 0.5.0 -> 0.6.0 (also patch, major)
 *   pnpm release:prepare 0.7.0-rc.1 [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { entryFiles, foldChanges } from './changes.js';

const root = path.resolve(import.meta.dirname, '../..');
const PACKAGE = path.join(root, 'packages/cli/package.json');
const CHANGELOG = path.join(root, 'CHANGELOG.md');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const NEXT = /^(.*-next\.)(\d+)$/;

/** The `next` step: raise the prerelease number, or start one after a release. */
function nextPrerelease(
  current: string,
  major: number,
  minor: number,
  prerelease: boolean,
): string {
  const bumped = NEXT.exec(current);
  if (bumped) return `${bumped[1]}${Number(bumped[2]) + 1}`;
  if (prerelease) throw new Error(`${current} is not a -next.N version; give the version itself.`);
  return `${major}.${minor + 1}.0-next.1`;
}

/** The version a release step leads to, or throws when `step` does not fit `current`. */
export function nextVersion(current: string, step: string): string {
  const match = SEMVER.exec(current);
  if (!match) throw new Error(`The current version "${current}" is not a version.`);
  const [major = 0, minor = 0, patch = 0] = match.slice(1, 4).map(Number);
  const prerelease = match[4] !== undefined;
  if (SEMVER.test(step)) return step;
  if (step === 'next') return nextPrerelease(current, major, minor, prerelease);
  if (step === 'release' && !prerelease) {
    throw new Error(`${current} is already a release; use patch, minor or major.`);
  }
  if (step === 'release') return `${major}.${minor}.${patch}`;
  if (step !== 'patch' && step !== 'minor' && step !== 'major') {
    throw new Error(`Unknown step "${step}". Use next, release, patch, minor, major or a version.`);
  }
  if (prerelease) throw new Error(`${current} is a prerelease; use release, next or a version.`);
  if (step === 'patch') return `${major}.${minor}.${patch + 1}`;
  return step === 'minor' ? `${major}.${minor + 1}.0` : `${major + 1}.0.0`;
}

/** The changelog with `## Unreleased` renamed to the version's heading. */
export function nameSection(changelog: string, version: string): string {
  if (!changelog.includes('## Unreleased\n')) throw new Error('CHANGELOG.md has no ## Unreleased.');
  return changelog.replace('## Unreleased\n', `## ${version}\n`);
}

/** The text of the version's section, without its heading. */
export function sectionOf(changelog: string, version: string): string {
  const start = changelog.indexOf(`## ${version}\n`);
  if (start === -1) return '';
  const body = changelog.slice(start + `## ${version}\n`.length);
  const end = body.search(/^## /m);
  return (end === -1 ? body : body.slice(0, end)).trim();
}

/** Points the `trayful` dependency of the two examples at a full release. */
function pinExamples(file: string, text: string, version: string): string {
  const exact = file.includes('extension');
  return text.replace(/("trayful": ")[^"]+(")/, `$1${exact ? '' : '^'}${version}$2`);
}

function git(...args: string[]): string {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

interface Report {
  dryRun: boolean;
  current: string;
  version: string;
  notes: string;
  changed: string[];
  folded: number;
}

/** Prints what changed, what users get, and the steps left to publish it. */
function report({ dryRun, current, version, notes, changed, folded }: Report) {
  const stable = !version.includes('-');
  const tag = `v${version}`;
  console.log(`${dryRun ? 'Would prepare' : 'Preparing'} ${current} -> ${version}\n`);
  console.log(`Changed: ${changed.join(', ')}`);
  console.log(`Folded ${folded} entries from changes/.\n`);
  const last = git('describe', '--tags', '--abbrev=0');
  const merged = last ? git('log', '--first-parent', '--format=  %s', `${last}..HEAD`) : '';
  console.log(`What users get in ${version}:\n\n${notes}\n`);
  if (merged) console.log(`Merged since ${last}:\n${merged}\n`);
  if (stable) {
    console.log(
      `Before you commit: fold the lines of earlier ${version}-next.N sections into ## ${version}, and check`,
    );
    console.log(`the release names in docs (grep -rn 'v0\\.' docs).\n`);
  }
  console.log('Next, in order:');
  console.log(
    '  1. Review: git diff, then run pnpm lint && pnpm validate:examples && pnpm docs:overview --check',
  );
  console.log('  2. Commit it and open a release pull request.');
  console.log(
    `  3. Merge it: the Release workflow tags ${tag} and publishes to ${stable ? 'latest' : 'the next tag'}.\n`,
  );
  console.log('This script never tags or pushes.');
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const step = args.find((arg) => !arg.startsWith('--'));
  if (!step)
    throw new Error(
      'Usage: pnpm release:prepare <next|release|patch|minor|major|version> [--dry-run]',
    );

  const pkg = await readFile(PACKAGE, 'utf8');
  const current = (JSON.parse(pkg) as { version: string }).version;
  const version = nextVersion(current, step);
  const stable = !version.includes('-');
  const tag = `v${version}`;

  if (git('tag', '--list', tag)) throw new Error(`The tag ${tag} already exists.`);
  if (git('status', '--porcelain')) console.warn('Note: the working tree has uncommitted changes.');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch && branch !== 'main') console.warn(`Note: you are on ${branch}, not main.`);

  const files = await entryFiles();
  const entries = await Promise.all(
    files.map((f) => readFile(path.join(root, 'changes', f), 'utf8')),
  );
  const changelog = nameSection(foldChanges(await readFile(CHANGELOG, 'utf8'), entries), version);
  const notes = sectionOf(changelog, version);
  if (!notes)
    throw new Error(`There are no changelog lines for ${version}; add changes/ entries first.`);

  const writes: [string, string][] = [
    [PACKAGE, pkg.replace(/("version": ")[^"]+(")/, `$1${version}$2`)],
    [CHANGELOG, changelog],
  ];
  if (stable) {
    for (const file of ['examples/extension/package.json', 'examples/referee/package.json']) {
      const full = path.join(root, file);
      writes.push([full, pinExamples(file, await readFile(full, 'utf8'), version)]);
    }
  }

  if (!dryRun) {
    for (const [file, text] of writes) await writeFile(file, text);
    for (const file of files) await rm(path.join(root, 'changes', file));
  }
  report({
    dryRun,
    current,
    version,
    notes,
    changed: writes.map(([f]) => path.relative(root, f)),
    folded: files.length,
  });
}

if (path.resolve(process.argv[1] ?? '') === import.meta.filename) {
  await main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
