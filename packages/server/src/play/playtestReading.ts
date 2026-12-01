// Reading playtest logs back, for the host's Playtests page and for agents: a summary
// of each, and what happened in words. Only what people at the table saw is shown, so
// reading a log never gives away a hidden card.
import type { PlaytestLine } from '@trayful/formats';
import { PlaytestError, playtestFiles, readPlaytest, startOf } from './playtestFiles.js';

/** A playtest at a glance, for lists. */
export interface PlaytestSummary {
  id: string;
  table: string;
  /** Whether it is still running. */
  recording: boolean;
  started: string;
  ended?: string;
  /** The manifest's `version` label when it started. */
  version?: string;
  /** The start of the project files' fingerprint when it started, enough to tell versions apart. */
  fingerprint: string;
  /** The commit, shortened, on a git-backed Trayful; with a `+` when the files had changed since. */
  commit?: string;
  /** Everyone who was at the table, made a change or wrote a note, by name. */
  players: string[];
  changes: number;
  notes: number;
  /** How many times the components changed while it ran. */
  projectChanges: number;
}

export function summarize(id: string, lines: readonly PlaytestLine[]): PlaytestSummary {
  const start = startOf(lines);
  const end = lines.findLast((line) => line.kind === 'end');
  const players = new Set(start.players.map((p) => p.name));
  for (const line of lines) {
    // Agents play without joining, so changes and notes name players too.
    const name = 'name' in line ? line.name : undefined;
    if (name) players.add(name);
  }
  return {
    id,
    table: start.table,
    recording: !end,
    started: start.at,
    ...(end ? { ended: end.at } : {}),
    ...(start.project.version ? { version: start.project.version } : {}),
    fingerprint: start.fingerprint.slice(0, 12),
    ...(start.git ? { commit: start.git.commit.slice(0, 7) + (start.git.changed ? '+' : '') } : {}),
    players: [...players],
    changes: lines.filter((line) => line.kind === 'change').length,
    notes: lines.filter((line) => line.kind === 'note').length,
    projectChanges: lines.filter((line) => line.kind === 'project-changed').length,
  };
}

/** One moment of a playtest, in words. */
interface TimelineEntry {
  at: string;
  /** The kind of log line it comes from, such as `change` or `project-changed`. */
  kind: PlaytestLine['kind'];
  text: string;
}

/** A playtest's summary and what happened, as people at the table saw it. */
export interface PlaytestReading extends PlaytestSummary {
  timeline: TimelineEntry[];
}

/** Every log of a project, summed up, and the ids of any that could not be read. */
export async function listPlaytests(
  projectDir: string,
): Promise<{ playtests: PlaytestSummary[]; unreadable?: string[] }> {
  const playtests: PlaytestSummary[] = [];
  const unreadable: string[] = [];
  for (const log of await playtestFiles(projectDir)) {
    try {
      playtests.push(summarize(log.id, await readPlaytest(log.file)));
    } catch {
      unreadable.push(log.id);
    }
  }
  return { playtests, ...(unreadable.length ? { unreadable } : {}) };
}

/** One log, by id. Without `moves`, the timeline leaves out the changes to the table. */
export async function readPlaytestLog(
  projectDir: string,
  id: string,
  { moves }: { moves: boolean },
): Promise<PlaytestReading> {
  const log = (await playtestFiles(projectDir)).find((f) => f.id === id);
  if (!log) throw new PlaytestError(`There is no playtest "${id}".`);
  const lines = await readPlaytest(log.file);
  const timeline = lines
    .filter((line) => moves || line.kind !== 'change')
    .flatMap((line) => {
      const text = textOf(line);
      return text ? [{ at: line.at, kind: line.kind, text }] : [];
    });
  return { ...summarize(id, lines), timeline };
}

/** What a log line says happened, in words; nothing for the first line. */
function textOf(line: PlaytestLine): string | undefined {
  switch (line.kind) {
    case 'change':
      return `${line.name ?? 'Trayful'} ${line.text}`;
    case 'note':
      return `${line.name} noted: ${line.text}`;
    case 'joined':
    case 'left':
      return `${line.name} ${line.kind}`;
    case 'project-changed':
      return projectChangeText(Object.keys(line.components), line.removed);
    case 'resumed':
      return 'Trayful started again after a gap';
    case 'end':
      return 'The playtest ended';
    default:
      return undefined;
  }
}

function projectChangeText(changed: string[], removed: string[] = []): string {
  const parts = [
    ...(changed.length ? [`changed ${changed.join(', ')}`] : []),
    ...(removed.length ? [`removed ${removed.join(', ')}`] : []),
  ];
  return `The components changed${parts.length ? `: ${parts.join('; ')}` : ''}`;
}
