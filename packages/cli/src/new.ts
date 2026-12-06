import path from 'node:path';
import { createProjectFolder, markBase } from '@trayful/server';
import { UsageError } from './errors.js';

/** `trayful new`: copies the starter project, or writes an empty one, into a new folder. */
export async function newProject(args: string[], out: (s: string) => void): Promise<number> {
  const nameAt = args.indexOf('--name');
  const name = nameAt >= 0 ? args[nameAt + 1] : undefined;
  const empty = args.includes('--empty');
  const dir = args.find((a, i) => !a.startsWith('--') && (nameAt < 0 || i !== nameAt + 1));
  if (!dir) throw new UsageError('Give a folder for the new project.');
  if (nameAt >= 0 && !name) throw new UsageError('--name needs a name.');
  const title = name ?? titleFor(dir);
  const folder = path.resolve(dir);
  await createProjectFolder(folder, title, { empty });
  // Where someone starts a project is where they keep projects: no need to ask on play.
  const parent = path.dirname(folder);
  if (path.dirname(parent) !== parent) await markBase(parent);
  out(`Created "${title}" in ${dir}. Play it with: trayful play ${dir}`);
  return 0;
}

/** A game name from a folder name: `my_little-game` becomes "My Little Game". */
function titleFor(dir: string): string {
  return path
    .basename(path.resolve(dir))
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
