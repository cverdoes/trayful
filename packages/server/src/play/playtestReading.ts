// Reading playtest logs back, for the host's Playtests page and for agents: a summary
// of each, and what happened in words. Only what people at the table saw is shown, so
// reading a log never gives away a hidden card.
import type { PlaytestLine } from '@trayful/formats';
import { PlaytestError, playtestFiles, readPlaytest, startOf } from './playtestFiles.js';
import { turnSummary, type TurnSummary } from './playtestTurns.js';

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
  /** How many answers the players gave to the questions at the end. */
  answers: number;
  /** The average answer to the first rating question, to one decimal, once anyone answered it. */
  rating?: number;
  /** How turns went, when anyone kept turns: rounds, and each player's turns and waits. */
  turns?: TurnSummary;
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
  const turns = turnSummary(lines);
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
    ...answersAtAGlance(lines),
    ...(turns ? { turns } : {}),
  };
}

function answersAtAGlance(lines: readonly PlaytestLine[]): { answers: number; rating?: number } {
  const answers = lines.filter((line) => line.kind === 'answer').length;
  const rating = answersOf(lines).find((q) => q.answer === 'rating')?.average;
  return { answers, ...(rating === undefined ? {} : { rating }) };
}

type Asked = Extract<PlaytestLine, { kind: 'questions' }>['questions'][number];
type Answer = Extract<PlaytestLine, { kind: 'answer' }>['answer'];

/** One question asked at the end, and what the players answered. */
interface QuestionAnswers {
  text: string;
  answer: Asked['answer'];
  /** Each answer, with who gave it unless the answers are anonymous. */
  answers: { name?: string; value: Answer }[];
  /** For a rating, the average answer to one decimal, once anyone answered. */
  average?: number;
}

/** The questions a log asked at the end, each with its answers in the order they came. */
function answersOf(lines: readonly PlaytestLine[]): QuestionAnswers[] {
  const asked = lines.find((line) => line.kind === 'questions');
  if (!asked) return [];
  const given = lines.filter((line) => line.kind === 'answer');
  return asked.questions.map(({ prompt, text, answer }) => {
    const answers = given
      .filter((line) => line.prompt === prompt)
      .map(({ name, answer: value }) => ({ ...(name ? { name } : {}), value }));
    const ratings = answers.flatMap(({ value }) => (typeof value === 'number' ? [value] : []));
    const average =
      answer === 'rating' && ratings.length
        ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
        : undefined;
    return { text, answer, answers, ...(average === undefined ? {} : { average }) };
  });
}

/** One moment of a playtest, in words. */
interface TimelineEntry {
  at: string;
  /** The kind of log line it comes from, such as `change` or `project-changed`. */
  kind: PlaytestLine['kind'];
  text: string;
  /** The step of a replay that shows the table at that moment: after a change, that change. */
  step: number;
}

/** A playtest's summary and what happened, as people at the table saw it. */
export interface PlaytestReading extends PlaytestSummary {
  timeline: TimelineEntry[];
  /** The questions asked at the end, with the answers; empty when none were asked. */
  questions: QuestionAnswers[];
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

/**
 * One log, by id. Without `moves`, the timeline leaves out the changes to the table and
 * says instead when the turn passed.
 */
export async function readPlaytestLog(
  projectDir: string,
  id: string,
  { moves }: { moves: boolean },
): Promise<PlaytestReading> {
  const log = (await playtestFiles(projectDir)).find((f) => f.id === id);
  if (!log) throw new PlaytestError(`There is no playtest "${id}".`);
  const lines = await readPlaytest(log.file);
  let step = 0;
  const timeline = lines.flatMap((line): TimelineEntry[] => {
    if (line.kind === 'change') step++;
    const text = textOf(line);
    // A change of turn says whose it is now, so the turn's own line only stands in for it without moves.
    if (!text || line.kind === (moves ? 'turn' : 'change')) return [];
    return [{ at: line.at, kind: line.kind, text, step }];
  });
  return { ...summarize(id, lines), timeline, questions: answersOf(lines) };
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
    case 'turn':
      return turnText(line);
    case 'project-changed':
      return projectChangeText(Object.keys(line.components), line.removed);
    case 'questions':
      return `${namesOf(line.to)} ${line.to.length === 1 ? 'was' : 'were'} asked ${count(line.questions.length, 'question')}`;
    case 'resumed':
      return 'Trayful started again after a gap';
    case 'end':
      return 'The playtest ended';
    case 'start':
    case 'answer':
      return undefined;
  }
}

function turnText(line: Extract<PlaytestLine, { kind: 'turn' }>): string {
  if (line.round === undefined) return 'Turns stopped';
  return `Round ${line.round}: ${line.name ? `${line.name}'s` : "everyone's"} turn`;
}

function projectChangeText(changed: string[], removed: string[] = []): string {
  const parts = [
    ...(changed.length ? [`changed ${changed.join(', ')}`] : []),
    ...(removed.length ? [`removed ${removed.join(', ')}`] : []),
  ];
  return `The components changed${parts.length ? `: ${parts.join('; ')}` : ''}`;
}

function namesOf(people: readonly { name: string }[]): string {
  const names = people.map(({ name }) => name);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? 'Nobody');
}

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
