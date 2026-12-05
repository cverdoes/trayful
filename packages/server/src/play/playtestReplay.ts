// Replaying a finished playtest: the table rebuilt from the log, step by step, with the
// core that played it. A replay shows everything, every hand and every piece in a bag,
// so it is for the host, and only once the game is over.
import {
  fromTableFile,
  TableEngine,
  toTableFile,
  type Command,
  type TableState,
} from '@trayful/core';
import type { ComponentType, PlaytestLine, TableFile } from '@trayful/formats';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { checkLimits, noLimits, type Limits } from './limits.js';
import {
  PlaytestError,
  componentsAfter,
  playtestFiles,
  readPlaytest,
  startOf,
} from './playtestFiles.js';

type Components = Record<string, ComponentType>;

/** The table at one step of a playtest, and what it needs to be drawn. */
export interface ReplayFrame {
  id: string;
  /** Which step: 0 is the table as the playtest started, then one for each change. */
  step: number;
  /** How many changes the playtest had. */
  steps: number;
  /** The table right after the step, with nothing hidden. */
  state: TableFile;
  /** The components as they were defined at that step. */
  components: Components;
  /** Everyone the log names, by id, to say whose hand is whose. */
  players: Record<string, string>;
}

/** A playtest rebuilt once: the table after every step, and the components of each. */
interface Replay {
  states: TableState[];
  /** Which entry of `versions` each step was played with. */
  version: number[];
  versions: Components[];
  players: Record<string, string>;
}

const CACHED = 3;

/**
 * Replays of a workspace's finished playtests. The logs replayed lately are kept, by
 * file, so stepping through one rebuilds it only once.
 */
export class PlaytestReplays {
  private cache = new Map<string, { stamp: string; replay: Replay }>();

  /** `limits` is asked each time, so a workspace's limits may be set after it is made. */
  constructor(private readonly limits: () => Limits = () => noLimits) {}

  /** The table of a finished playtest at `step`, which is kept between 0 and the last step. */
  async frame(projectDir: string, id: string, step: number): Promise<ReplayFrame> {
    const log = (await playtestFiles(projectDir)).find((f) => f.id === id);
    if (!log) throw new PlaytestError(`There is no playtest "${id}".`);
    if (log.recording) throw new PlaytestError('A playtest can be replayed once it has ended.');
    const replay = await this.replayOf(log.file, path.basename(projectDir));
    const last = replay.states.length - 1;
    const at = Number.isInteger(step) ? Math.min(Math.max(step, 0), last) : 0;
    return {
      id,
      step: at,
      steps: last,
      state: toTableFile(replay.states[at]!),
      components: replay.versions[replay.version[at]!]!,
      players: replay.players,
    };
  }

  /** Drops a log's replay, such as one of a playtest that was deleted. */
  forget(file: string): void {
    this.cache.delete(file);
  }

  private async replayOf(file: string, project: string): Promise<Replay> {
    const { size, mtimeMs } = await stat(file);
    const stamp = `${size}:${mtimeMs}`;
    const cached = this.cache.get(file);
    if (cached?.stamp === stamp) return cached.replay;
    await checkLimits(this.limits(), { kind: 'replay', project, bytes: size });
    const replay = rebuild(await readPlaytest(file));
    this.cache.delete(file);
    this.cache.set(file, { stamp, replay });
    for (const old of [...this.cache.keys()].slice(0, Math.max(0, this.cache.size - CACHED))) {
      this.cache.delete(old);
    }
    return replay;
  }
}

/**
 * Plays a log's changes again from its first table, as the engine at the table made
 * them: moves by their command, undo and redo by whose they were. A gap in the log
 * starts the history afresh, as the restart that caused it did.
 */
function rebuild(lines: readonly PlaytestLine[]): Replay {
  const start = startOf(lines);
  const versions: Components[] = [start.components];
  let components = start.components;
  let engine = new TableEngine(fromTableFile(start.state), components);
  const replay: Replay = { states: [engine.state], version: [0], versions, players: {} };
  for (const line of lines) {
    noteNames(replay.players, line);
    if (line.kind === 'project-changed') {
      components = componentsAfter(components, line);
      versions.push(components);
      engine.setCatalog(components);
    } else if (line.kind === 'resumed') {
      engine = new TableEngine(engine.state, components);
    } else if (line.kind === 'change') {
      replayChange(engine, line, replay.states.length);
      replay.states.push(engine.state);
      replay.version.push(versions.length - 1);
    }
  }
  return replay;
}

function replayChange(
  engine: TableEngine,
  line: Extract<PlaytestLine, { kind: 'change' }>,
  step: number,
): void {
  try {
    if (line.change === 'undo') engine.undo(line.player);
    else if (line.change === 'redo') engine.redo(line.player);
    else if (line.state) engine.replace(fromTableFile(line.state), line.player);
    // The engine checks a logged command as it checks one from a browser.
    else if (line.command) engine.dispatch(line.command as Command, line.player);
  } catch (err) {
    // A log edited by hand, or from a newer Trayful, may hold a change this one cannot make.
    const why = err instanceof Error ? err.message : String(err);
    throw new PlaytestError(`The replay cannot follow step ${step}: ${why}`);
  }
}

function noteNames(players: Record<string, string>, line: PlaytestLine): void {
  if (line.kind === 'start') for (const { id, name } of line.players) players[id] = name;
  if (line.kind === 'questions') for (const { id, name } of line.to) players[id] = name;
  if ('player' in line && line.player && 'name' in line && line.name) {
    players[line.player] = line.name;
  }
}
