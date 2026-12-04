// Where playtest logs live in a project, and reading them back.
import { lstat, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { PlaytestLine, type ComponentType, type PlaytestStart } from '@trayful/formats';

/** How the log of a playtest still running ends: git syncs leave these out. */
export const RECORDING_SUFFIX = '.recording.jsonl';
const FINISHED_SUFFIX = '.jsonl';

/** The folder of a project's playtest logs. */
export function playtestsDir(projectDir: string): string {
  return path.join(projectDir, 'playtests');
}

/** One log in a project's `playtests/` folder. */
export interface PlaytestFile {
  /** Its name without the ending, such as `2026-11-29-table-1-2`. */
  id: string;
  file: string;
  /** Whether the playtest is still running. */
  recording: boolean;
}

/**
 * Whether the project's `playtests/` folder is a plain folder of its own. A kit or a
 * repository could make it, or a log in it, a symbolic link to somewhere else on the
 * computer, and Trayful appends to logs.
 */
export async function ownPlaytestsDir(projectDir: string): Promise<boolean> {
  const stats = await lstat(playtestsDir(projectDir)).catch(() => undefined);
  return !!stats?.isDirectory();
}

/** The project's playtest logs, by id: plain files only, never symbolic links. */
export async function playtestFiles(projectDir: string): Promise<PlaytestFile[]> {
  if (!(await ownPlaytestsDir(projectDir))) return [];
  const dir = playtestsDir(projectDir);
  return (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(FINISHED_SUFFIX))
    .map(({ name }) => {
      const recording = name.endsWith(RECORDING_SUFFIX);
      const id = name.slice(0, -(recording ? RECORDING_SUFFIX : FINISHED_SUFFIX).length);
      return { id, file: path.join(dir, name), recording };
    })
    .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

/**
 * Deletes a finished playtest's log, found by id among the project's own logs, and
 * returns its file. One still recording is refused, since the table writes to it.
 */
export async function deletePlaytest(projectDir: string, id: string): Promise<string> {
  const log = (await playtestFiles(projectDir)).find((f) => f.id === id);
  if (!log) throw new PlaytestError(`There is no playtest "${id}".`);
  if (log.recording) throw new PlaytestError('End the playtest before you delete it.');
  await rm(log.file);
  return log.file;
}

/** The file a finished playtest's log moves to. */
export function finishedFile(recording: string): string {
  return recording.slice(0, -RECORDING_SUFFIX.length) + FINISHED_SUFFIX;
}

/**
 * A new log's id: the day, the table and a number, such as `2026-11-29-table-1-2` for
 * the second playtest at `table-1` that day.
 */
export function nextPlaytestId(taken: readonly PlaytestFile[], table: string, now: Date): string {
  const day = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  const prefix = `${day}-${table}-`;
  const numbers = taken
    .filter((f) => f.id.startsWith(prefix) && /^\d+$/.test(f.id.slice(prefix.length)))
    .map((f) => Number(f.id.slice(prefix.length)));
  return `${prefix}${Math.max(0, ...numbers) + 1}`;
}

/** Thrown when a log cannot be read as one. */
export class PlaytestError extends Error {}

/**
 * The lines of a log. A line that does not parse is skipped: the last one may be cut
 * short when the server stopped while writing it.
 */
export async function readPlaytest(file: string): Promise<PlaytestLine[]> {
  const lines: PlaytestLine[] = [];
  for (const text of (await readFile(file, 'utf8')).split('\n')) {
    if (!text.trim()) continue;
    try {
      const parsed = PlaytestLine.safeParse(JSON.parse(text));
      if (parsed.success) lines.push(parsed.data);
    } catch {
      // A line cut short.
    }
  }
  startOf(lines, file);
  return lines;
}

/** The start line of a log, which every log has first. */
export function startOf(lines: readonly PlaytestLine[], file = 'The log'): PlaytestStart {
  const first = lines[0];
  if (first?.kind !== 'start') {
    throw new PlaytestError(`${path.basename(file)} is not a playtest log.`);
  }
  return first;
}

/** The components after a start or project-changed line, from those before it. */
export function componentsAfter(
  components: Record<string, ComponentType>,
  line: Extract<PlaytestLine, { kind: 'start' | 'project-changed' }>,
): Record<string, ComponentType> {
  const removed = new Set(line.kind === 'project-changed' ? line.removed : []);
  return Object.fromEntries(
    Object.entries({ ...components, ...line.components }).filter(([id]) => !removed.has(id)),
  );
}
