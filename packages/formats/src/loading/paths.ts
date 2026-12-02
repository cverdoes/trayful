// Where a file a project names may be: inside the project folder, and nowhere else.
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';

/**
 * The full path of a file a project names, or undefined when it leads outside the
 * project folder `dir` (an absolute path), whether by `..` or through a symbolic link.
 * Projects come from other people's kits and from repositories anyone with push access
 * writes to, so a name in one must never reach the rest of the computer.
 */
export function projectPath(dir: string, file: string): string | undefined {
  const full = path.resolve(dir, file);
  return full.startsWith(dir + path.sep) && stillInside(dir, full) ? full : undefined;
}

/** What to say about a file a project names outside its folder. */
export function outsideMessage(file: string): string {
  return `"${file}" is outside the project folder. Keep every file the project uses inside its folder.`;
}

/**
 * Whether a path inside a folder stays inside once symbolic links are followed: a link
 * in a project, such as one from a cloned repository, must not lead to files elsewhere.
 * The path need not exist yet; its nearest existing folder decides. A link that leads
 * nowhere is refused, since writing through it would create its target.
 */
function stillInside(dir: string, full: string): boolean {
  let existing = full;
  while (!lstatSync(existing, { throwIfNoEntry: false })) existing = path.dirname(existing);
  try {
    const root = realpathSync(dir);
    const real = realpathSync(existing);
    return real === root || real.startsWith(root + path.sep);
  } catch {
    return false;
  }
}
