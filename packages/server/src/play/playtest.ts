// Recording a playtest: every change at a table, written to a log in the project as it happens.
import { appendFile, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  toTableFile,
  type Command,
  type HistoryStep,
  type PlayerInfo,
  type PlaytestStatus,
  type TableEvent,
  type TableState,
} from '@trayful/core';
import {
  NOTE_LENGTH,
  PLAYTEST_FORMAT,
  type ComponentType,
  type PlaytestLine,
  type ResolvedProject,
} from '@trayful/formats';
import type { EventFeed } from './feed.js';
import type { PromptBoard } from './prompts.js';
import {
  PlaytestError,
  componentsAfter,
  finishedFile,
  nextPlaytestId,
  ownPlaytestsDir,
  playtestFiles,
  playtestsDir,
  readPlaytest,
  RECORDING_SUFFIX,
} from './playtestFiles.js';
import { projectFingerprint } from './projectFiles.js';

/** Where a git-backed project's files stood: their commit, and whether they changed since. */
export interface GitVersion {
  commit: string;
  changed: boolean;
}

/** What a playtest records from: the table being played. */
export interface PlaytestTable {
  readonly project: ResolvedProject;
  readonly tableName: string;
  readonly engine: { readonly state: TableState };
  readonly events: EventFeed;
  readonly prompts: PromptBoard;
  /** Who is at the table, and the players with the `also` ids wherever they are. */
  roster(also?: Iterable<string>): PlayerInfo[];
  /** Makes a change on behalf of a player, as if they had made it themselves. */
  act(player: string | undefined, command: Command): void;
}

/** What starting a playtest takes beyond the table. */
export interface PlaytestStartOptions {
  /** The player who started it. */
  by?: string;
  git?: GitVersion;
}

/** A playtest that was ended: its id, and where its log now is. */
export interface EndedPlaytest {
  id: string;
  file: string;
  changes: number;
}

/** The most pieces a note names: more than anyone selects to point at. */
const MAX_ABOUT = 50;

/** The component definitions of a project, without the loader's bookkeeping. */
export function componentsOf(project: ResolvedProject): Record<string, ComponentType> {
  return Object.fromEntries(
    Object.entries(project.types).map(
      ([id, { source: _source, normalizedFields: _fields, ...type }]) => [id, type],
    ),
  );
}

type ChangeEvent = Extract<TableEvent, { kind: 'changed' }>;

/**
 * One playtest being recorded. Lines are written in the order things happen, one at a
 * time; the first write that fails stops the recording, and `flush` reports it.
 */
export class Playtest {
  private writing: Promise<void> = Promise.resolve();
  private failure: Error | undefined;
  private file = '';
  private logId = '';
  private startedAt = '';
  private changes = 0;
  private notes = 0;
  private fingerprint = '';
  private components: Record<string, ComponentType> = {};
  /** Everyone who started the playtest, was at the table, made a change or wrote a note, by id. */
  private took = new Set<string>();
  private readonly stopListening: () => void;
  private ended?: (file: string) => void;
  /** Where the log is once the playtest has ended; never settles if ending failed. */
  private readonly ending = new Promise<string>((resolve) => {
    this.ended = resolve;
  });

  private constructor(private readonly table: PlaytestTable) {
    this.stopListening = table.events.listen((event) => this.heard(event));
  }

  /** Starts recording a table. The log is written as soon as its first line is ready. */
  static start(table: PlaytestTable, options: PlaytestStartOptions = {}): Playtest {
    const playtest = new Playtest(table);
    const at = now();
    const state = toTableFile(table.engine.state);
    const players = table.roster().map(({ id, name }) => ({ id, name }));
    playtest.startedAt = at;
    for (const { id } of players) playtest.took.add(id);
    if (options.by) playtest.took.add(options.by);
    playtest.queue(async () => {
      const { project, tableName } = table;
      const dir = playtestsDir(project.dir);
      await mkdir(dir, { recursive: true });
      if (!(await ownPlaytestsDir(project.dir))) {
        throw new PlaytestError('The playtests folder of this project is a link to another place.');
      }
      const id = nextPlaytestId(await playtestFiles(project.dir), tableName, new Date(at));
      playtest.logId = id;
      playtest.file = path.join(dir, `${id}${RECORDING_SUFFIX}`);
      playtest.fingerprint = await projectFingerprint(project.dir);
      playtest.components = componentsOf(project);
      await playtest.append({
        kind: 'start',
        format: PLAYTEST_FORMAT,
        at,
        project: {
          id: path.basename(project.dir),
          name: project.manifest.name,
          ...(project.manifest.version ? { version: project.manifest.version } : {}),
        },
        table: tableName,
        ...(options.by ? { by: options.by } : {}),
        fingerprint: playtest.fingerprint,
        ...(options.git ? { git: options.git } : {}),
        players,
        state,
        components: playtest.components,
      });
    });
    return playtest;
  }

  /**
   * Picks up the playtest that was running at a table when the server stopped, if any,
   * noting the gap and any change to the project files since.
   */
  static async resume(table: PlaytestTable): Promise<Playtest | undefined> {
    for (const log of await playtestFiles(table.project.dir)) {
      if (!log.recording) continue;
      // A log that cannot be read never keeps its table from opening.
      const lines = await readPlaytest(log.file).catch(() => []);
      if (lines[0]?.kind !== 'start' || lines[0].table !== table.tableName) continue;
      const playtest = new Playtest(table);
      playtest.file = log.file;
      playtest.logId = log.id;
      playtest.catchUp(lines);
      playtest.queue(() => playtest.append({ kind: 'resumed', at: now() }));
      playtest.projectChanged();
      await playtest.flush();
      return playtest;
    }
    return undefined;
  }

  /** The log's id, once its first line is written. */
  get id(): string {
    return this.logId;
  }

  /** The log's id and when the playtest started, for people at the table. */
  get status(): PlaytestStatus {
    return { id: this.logId, started: this.startedAt, notes: this.notes };
  }

  /**
   * Records a note from someone at the table, about the pieces named if any. Throws
   * when there is nothing to write, or too much.
   */
  note(player: string, text: string, about: readonly string[] = []): void {
    const written = text.trim();
    if (!written) throw new PlaytestError('Write something in the note.');
    if (written.length > NOTE_LENGTH) {
      throw new PlaytestError(`A note can be at most ${NOTE_LENGTH} characters long.`);
    }
    const { objects } = this.table.engine.state;
    const pieces = [...new Set(about)]
      .filter((id) => Object.hasOwn(objects, id))
      .slice(0, MAX_ABOUT);
    const name = this.table.roster().find((p) => p.id === player)?.name ?? player;
    this.notes++;
    this.took.add(player);
    const line: PlaytestLine = {
      kind: 'note',
      at: now(),
      player,
      name,
      text: written,
      ...(pieces.length ? { about: pieces } : {}),
      after: this.changes,
    };
    this.queue(() => this.append(line));
  }

  /** The people who played, by name, to ask when it ends; agents and engines are left out. */
  get people(): { id: string; name: string }[] {
    return this.table
      .roster(this.took)
      .filter((p) => p.kind === 'person' && p.role !== 'engine' && this.took.has(p.id))
      .map(({ id, name }) => ({ id, name }));
  }

  /** Where the log will be once the playtest has ended; never settles if ending failed. */
  get finished(): Promise<string> {
    return this.ending;
  }

  /** Records a change to the table, as people watching saw it. */
  changed(event: ChangeEvent, command: HistoryStep, state: TableState): void {
    this.changes++;
    if (event.player) this.took.add(event.player);
    const line: PlaytestLine = {
      kind: 'change',
      at: event.at,
      change: event.change,
      ...(event.player ? { player: event.player, name: event.name } : {}),
      text: event.text,
      ...(event.change === 'apply' ? { command } : {}),
      ...(command.type === 'replace' ? { state: toTableFile(state) } : {}),
    };
    this.queue(() => this.append(line));
  }

  /**
   * Records a new version of the components, if the project files really changed. The
   * components are those loaded now, and `fingerprint` is of the files read before
   * them; without one, such as after a restart, the files are read here.
   */
  projectChanged(fingerprint?: string): void {
    const at = now();
    const components = componentsOf(this.table.project);
    const { dir } = this.table.project;
    this.queue(async () => {
      const files = fingerprint ?? (await projectFingerprint(dir));
      if (files === this.fingerprint) return;
      const changed = Object.fromEntries(
        Object.entries(components).filter(
          ([id, type]) => JSON.stringify(type) !== JSON.stringify(this.components[id]),
        ),
      );
      const removed = Object.keys(this.components).filter((id) => !components[id]);
      this.fingerprint = files;
      this.components = components;
      await this.append({
        kind: 'project-changed',
        at,
        fingerprint: files,
        components: changed,
        ...(removed.length ? { removed } : {}),
      });
    });
  }

  /**
   * Ends the playtest: writes the questions asked if any, then the end, and gives the
   * log its finished name.
   */
  async end(by?: string, questions?: PlaytestLine): Promise<EndedPlaytest> {
    this.stopListening();
    const at = now();
    this.queue(async () => {
      if (questions) await this.append(questions);
      await this.append({ kind: 'end', at, ...(by ? { by } : {}), changes: this.changes });
      const finished = finishedFile(this.file);
      await rename(this.file, finished);
      this.file = finished;
    });
    await this.flush();
    this.ended?.(this.file);
    return { id: this.logId, file: this.file, changes: this.changes };
  }

  /** Waits for every line so far to be written. Throws if one could not be. */
  async flush(): Promise<void> {
    await this.writing;
    if (this.failure) throw this.failure;
  }

  /** Stops recording and throws the log away, as if the playtest had never run. */
  async discard(): Promise<void> {
    this.stopListening();
    await this.writing;
    await rm(this.file, { force: true });
  }

  /** Stops listening and writes what is left, leaving the playtest to resume later. */
  async close(): Promise<void> {
    this.stopListening();
    await this.writing;
  }

  /** Takes over where a log left off: its count of changes and its latest components. */
  private catchUp(lines: readonly PlaytestLine[]): void {
    for (const line of lines) {
      if (line.kind === 'start') this.startedAt = line.at;
      for (const id of playersIn(line)) this.took.add(id);
      if (line.kind === 'change') this.changes++;
      if (line.kind === 'note') this.notes++;
      if (line.kind === 'start' || line.kind === 'project-changed') {
        this.fingerprint = line.fingerprint;
        this.components = componentsAfter(this.components, line);
      }
    }
  }

  /** Records a new turn, as the feed told of it. */
  private turned({ at, round, player, name }: Extract<TableEvent, { kind: 'turn' }>): void {
    const line: PlaytestLine = {
      kind: 'turn',
      at,
      ...(round === undefined ? {} : { round }),
      ...(player === undefined ? {} : { player, name: name ?? player }),
    };
    this.queue(() => this.append(line));
  }

  /** Records who comes and goes, and each new turn. */
  private heard(event: TableEvent): void {
    if (event.kind === 'turn') return this.turned(event);
    if (event.kind !== 'joined' && event.kind !== 'left') return;
    const { kind, at, player } = event;
    this.took.add(player);
    // Someone joining is on the roster only once the table has taken them in, just after.
    this.queue(() => {
      const name = this.table.roster().find((p) => p.id === player)?.name ?? player;
      return this.append({ kind, at, player, name });
    });
  }

  private queue(step: () => Promise<void>): void {
    this.writing = this.writing.then(async () => {
      if (this.failure) return;
      try {
        await step();
      } catch (err) {
        this.failure = err instanceof Error ? err : new Error(String(err));
      }
    });
  }

  private append(line: PlaytestLine): Promise<void> {
    return appendFile(this.file, JSON.stringify(line) + '\n');
  }
}

function now(): string {
  return new Date().toISOString();
}

/** Who a line says was at the table. */
function playersIn(line: PlaytestLine): string[] {
  if (line.kind === 'start')
    return [...line.players.map(({ id }) => id), ...(line.by ? [line.by] : [])];
  if (line.kind === 'change' || line.kind === 'note' || line.kind === 'joined') {
    return line.player ? [line.player] : [];
  }
  return [];
}
