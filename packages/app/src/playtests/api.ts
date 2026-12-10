// The host's playtest routes, as the toolbar and the Playtests page call them.
import type { ComponentType, TableFile } from '@trayful/formats/browser';
import { json, post } from '../http';

/** A playtest at a glance, as the server lists them. */
export interface PlaytestSummary {
  id: string;
  table: string;
  recording: boolean;
  started: string;
  ended?: string;
  /** The project's version label when it started. */
  version?: string;
  /** Enough of the project files' fingerprint to tell versions apart. */
  fingerprint: string;
  /** The commit on a git-backed Trayful, with a `+` when the files had changed since. */
  commit?: string;
  players: string[];
  changes: number;
  notes: number;
  /** How many times the components changed while it ran. */
  projectChanges: number;
  /** How many answers the players gave to the questions at the end. */
  answers: number;
  /** The average answer to the first rating question, once anyone answered it. */
  rating?: number;
  /** How turns went, when anyone kept turns. */
  turns?: TurnSummary;
}

/** The rounds a playtest reached, and each player's turns and waits between them. */
export interface TurnSummary {
  rounds: number;
  players: {
    name: string;
    turns: number;
    averageSeconds: number;
    longestWaitSeconds?: number;
  }[];
}

/** One moment of a playtest, in words. */
interface TimelineEntry {
  at: string;
  kind: 'change' | 'note' | 'questions' | 'joined' | 'left' | 'project-changed' | 'resumed' | 'end';
  text: string;
  /** The step of the replay that shows the table at that moment: after a change, that change. */
  step: number;
}

/** One question asked at the end, and what the players answered. */
export interface QuestionAnswers {
  text: string;
  answer: 'rating' | 'text' | 'choice';
  /** Who answered, unless the answers are anonymous, and what. */
  answers: { name?: string; value: number | string }[];
  /** For a rating, the average answer. */
  average?: number;
}

export interface PlaytestReading extends PlaytestSummary {
  timeline: TimelineEntry[];
  questions: QuestionAnswers[];
}

const query = (project: string) => `?project=${encodeURIComponent(project)}`;

/** Starts recording a playtest at a table. */
export async function startPlaytest(at: { project: string; table: string }): Promise<void> {
  await post('/api/playtest/start', at);
}

/** Ends the playtest recording at a table. */
export async function endPlaytest(at: { project: string; table: string }): Promise<void> {
  await post('/api/playtest/end', at);
}

/** Stops the playtest recording at a table and throws its log away. */
export async function discardPlaytest(at: { project: string; table: string }): Promise<void> {
  await post('/api/playtest/discard', at);
}

/** The project's playtests, oldest first, and the ids of logs that could not be read. */
export async function fetchPlaytests(
  project: string,
): Promise<{ playtests: PlaytestSummary[]; unreadable?: string[] }> {
  return json(await fetch(`/api/playtests${query(project)}`));
}

/** One playtest, with everything that happened in it. */
export async function fetchPlaytest(project: string, id: string): Promise<PlaytestReading> {
  return json(await fetch(`/api/playtests/${encodeURIComponent(id)}${query(project)}`));
}

/** The table at one step of a finished playtest, with nothing hidden. */
export interface ReplayFrame {
  id: string;
  /** 0 is the table as the playtest started, then one step for each change. */
  step: number;
  steps: number;
  state: TableFile;
  /** The components as they were at that step. */
  components: Record<string, ComponentType>;
  /** Names by player id, to say whose hand is whose. */
  players: Record<string, string>;
}

/** The table of a finished playtest right after `step`. */
export async function fetchReplay(project: string, id: string, step: number): Promise<ReplayFrame> {
  return json(
    await fetch(`/api/playtests/${encodeURIComponent(id)}/replay${query(project)}&step=${step}`),
  );
}

/** Deletes a finished playtest's log from the project. */
export async function deletePlaytest(project: string, id: string): Promise<void> {
  await json(
    await fetch(`/api/playtests/${encodeURIComponent(id)}${query(project)}`, { method: 'DELETE' }),
  );
}
