import { randomBytes } from 'node:crypto';
import path from 'node:path';
import {
  AliasBook,
  fullView,
  handCounts,
  PromptError,
  resolveAliases,
  viewFor,
  type Command,
  type PlayerInfo,
  hasSurface,
  setupSummaries,
  startOver,
  type NewTableOptions,
  syncTable,
  type RenderRequest,
  TableEngine,
  type Activity,
  type ClientMessage,
  type ProjectView,
  type ServerMessage,
} from '@trayful/core';
import { formatDiagnostic, kitColors, loadProject, type ResolvedProject } from '@trayful/formats';
import { AgentPace } from './pace.js';
import * as activities from './activity.js';
import { errorReply } from './errors.js';
import { EventFeed } from './feed.js';
import { Looking } from './looking.js';
import { Pointing } from './pointing.js';
import { PictureRequests, SnapshotError } from './pictures.js';
import { AGENT_PLAYER, isHost, tableKey, type PlayerDirectory } from './players.js';
import { componentsOf } from './playtest.js';
import { PlaytestRecorder } from './playtestRecorder.js';
import { PromptBoard } from './prompts.js';
import { rosterOf } from './roster.js';
import { checkPromptReach, checkReach, checkSeating, promptAsSeenBy } from './reach.js';
import { SetupWatch } from './setupWatch.js';
import {
  ProjectLoadError,
  promptsFile,
  readOrMakeTable,
  readSavedPrompts,
  checkTableName,
  tableFile,
  writeTable,
} from './tableFiles.js';

export { SnapshotError } from './pictures.js';
export type { PlayerDirectory } from './players.js';
export { tableFile } from './tableFiles.js';

export { ProjectLoadError } from './tableFiles.js';

type Listener = (message: ServerMessage) => void;

export interface SessionOptions {
  seed?: number;
  setup?: string | false;
  /** Players to set up a new table for, with a setup that takes a count. */
  playerCount?: number;
  saveDelayMs?: number;
  /**
   * Holds each agent change until it has played out on the tables of people watching,
   * so a burst of agent moves shows one at a time. Default true.
   */
  agentPace?: boolean;
  version?: number;
  players?: PlayerDirectory;
  /** Whether the table was just set up, rather than read from its file. */
  fresh?: boolean;
}

/**
 * One open table: the loaded project, its engine and its file on disk.
 * Every client message goes through `handle`, and every change is saved
 * to `tables/<name>.json` shortly after it happens.
 */
export class TableSession {
  private revision = 0;
  /** Who is watching, and as which player (none for a spectator who sees no hand). */
  private listeners = new Map<Listener, string | undefined>();
  private aliases = new AliasBook(() => randomBytes(5).toString('hex'));
  /** Players who have been at this table, and when they last acted. */
  private seen = new Map<string, number>();
  private players: PlayerDirectory | undefined;
  private saveTimer: NodeJS.Timeout | undefined;
  private saving: Promise<void> = Promise.resolve();
  private activity: Activity | undefined;
  /** When someone last watched this table, left it or changed it. */
  private lastActive = Date.now();
  /** Holds the agent back until people watching have seen its latest change. */
  readonly pace: AgentPace;
  // Only the host's own browsers draw for the agent; see `PictureRequests`.
  private pictures = new PictureRequests(() =>
    [...this.listeners].filter(([, v]) => isHost(this.players, v)).map(([listener]) => listener),
  );
  /** What happens at this table, for whatever runs the game to follow. */
  readonly events = new EventFeed();
  private readonly pointing = new Pointing((m) => this.broadcast(m));
  /** Piles players are looking through in private. */
  readonly looking = new Looking(this.listeners);
  /** Questions and messages for players, asked by whatever runs the game. */
  readonly prompts = new PromptBoard(
    this.events,
    (players) => {
      this.sendPrompts(players);
      this.scheduleSave();
    },
    (request, to) => checkPromptReach(this.engine.state, this.project.types, request, to),
  );

  private readonly saveDelayMs: number;
  private readonly setupWatch: SetupWatch;
  private version: number;
  /** Records playtests at this table. */
  readonly playtests = new PlaytestRecorder(this, (message) => this.broadcast(message));

  private constructor(
    private current: ResolvedProject,
    readonly tableName: string,
    readonly engine: TableEngine,
    options: SessionOptions,
  ) {
    this.saveDelayMs = options.saveDelayMs ?? 250;
    this.pace = new AgentPace(options.agentPace ?? true);
    this.version = options.version ?? 1;
    this.players = options.players;
    // Before the listener below, so the state it sends knows of the change.
    this.setupWatch = new SetupWatch(engine, options.fresh ?? false);
    let before = engine.state;
    engine.subscribe((state, change) => {
      this.revision++;
      this.lastActive = Date.now();
      // Whoever sees everything knows every piece by its own id, so nothing is renamed.
      const player = this.activity?.player;
      const actor = player && !this.seesEverything(player) ? player : undefined;
      const renamed = this.aliases.follow(change, state, before, actor);
      if (this.activity) {
        const text = activities.landedText(this.activity.text, change.command, state);
        this.activity = { ...this.activity, text, from: activities.originsOf(before, state) };
      }
      const changed = activities.changedEvent(this.activity, change.kind, before, state);
      const event = this.events.push({ ...changed, revision: this.revision });
      this.playtests.changed(event, change.command, state);
      before = state;
      for (const [listener, viewer] of this.listeners) {
        listener(this.stateMessage(viewer, viewer === actor ? renamed : undefined));
      }
      this.looking.follow(change, state, this.aliases);
      // Stand-in ids may have changed, and prompts name pieces by them.
      this.sendPrompts(this.playersWaiting());
      this.scheduleSave();
    });
  }

  /** Loads a project and opens (or creates) one of its tables. */
  static async open(
    projectDir: string,
    tableName = 'table-1',
    options: SessionOptions = {},
  ): Promise<TableSession> {
    const { project, diagnostics } = await loadProject(projectDir);
    if (!project) {
      const problems = diagnostics.filter((d) => d.severity === 'error').map(formatDiagnostic);
      throw new ProjectLoadError(
        `The project "${path.basename(projectDir)}" has errors:\n  ${problems.join('\n  ')}`,
      );
    }
    return TableSession.create(project, tableName, options);
  }

  /** Opens (or creates) a table of a loaded project, brought in line with its files. */
  static async create(
    project: ResolvedProject,
    tableName = 'table-1',
    options: SessionOptions = {},
  ): Promise<TableSession> {
    checkTableName(tableName);
    const { state, fresh } = await readOrMakeTable(project, tableName, options);
    const session = new TableSession(project, tableName, new TableEngine(state, project.types), {
      ...options,
      fresh,
    });
    session.prompts.restore(await readSavedPrompts(promptsFile(project, tableName)));
    await session.save();
    return session;
  }

  get project(): ResolvedProject {
    return this.current;
  }

  get projectId(): string {
    return projectId(this.current);
  }

  /**
   * Switches to freshly loaded project files: new type definitions apply at once,
   * and the table picks up changed, added and removed components as one undoable step.
   * `fingerprint` is of the files as they were read, for a playtest running here.
   */
  setProject(project: ResolvedProject, version: number, fingerprint?: string): void {
    this.current = project;
    this.version = version;
    this.engine.setCatalog(project.types);
    this.playtests.projectChanged(fingerprint);
    this.broadcast({ type: 'project', view: this.view() });
    const synced = syncTable(this.engine.state, project);
    if (synced !== this.engine.state) this.engine.replace(synced);
  }

  /** Tells the people watching that the project files have errors. */
  reportProblems(problems: string[]): void {
    this.broadcast({ type: 'problems', problems });
  }

  get file(): string {
    return tableFile(this.project, this.tableName);
  }

  view(): ProjectView {
    return {
      project: projectId(this.project),
      version: this.version,
      name: this.project.manifest.name,
      table: this.tableName,
      assets: this.project.assets,
      playerColors: kitColors(this.project.manifest),
      legacy: this.project.legacy,
      setups: setupSummaries(this.project),
      ...(this.project.manifest.setup ? { setup: this.project.manifest.setup } : {}),
      // Strip loader bookkeeping; clients only need the type definitions.
      types: componentsOf(this.project),
      rules: this.project.rules,
    };
  }

  /** The table as one player may see it, with the pieces of theirs that changed name. */
  stateMessage(viewer?: string, renamed: Record<string, string> = {}): ServerMessage {
    const state = this.viewFor(viewer);
    return {
      type: 'state',
      state,
      revision: this.revision,
      // Each player undoes only their own changes.
      canUndo: this.engine.canUndoFor(viewer),
      canRedo: this.engine.canRedoFor(viewer),
      ...(this.setupWatch.now ? { untouched: true } : {}),
      ...(this.activity
        ? { activity: activities.activityFor(this.activity, state, this.namesFor(viewer)) }
        : {}),
      ...(Object.keys(renamed).length ? { renamed } : {}),
    };
  }

  /** The names a viewer knows pieces by: hidden ones by their stand-ins. */
  private namesFor(viewer: string | undefined): (id: string) => string {
    if (this.seesEverything(viewer)) return (id) => id;
    return (id) => activities.namedFor(this.engine.state, id, viewer, this.aliases);
  }

  /** The table as one player may see it: other hands and face-down faces hidden. */
  viewFor(viewer: string | undefined) {
    if (this.seesEverything(viewer)) return fullView(this.engine.state);
    return viewFor(this.engine.state, viewer, this.aliases, this.project.types);
  }

  /** Whether the host let a player, an engine, see everything at this table. */
  seesEverything(viewer: string | undefined): boolean {
    const key = tableKey(this.projectId, this.tableName);
    return viewer !== undefined && (this.players?.seesEverything?.(viewer, key) ?? false);
  }

  /**
   * Makes a change on behalf of an agent, labelled so people watching see what it did.
   * `commands` are what the change runs, so tables can animate them.
   */
  asAgent<T>(text: string, change: () => T, commands: readonly Command[] = []): T {
    return this.as(AGENT_PLAYER, text, change, commands);
  }

  /** Makes a change on behalf of a player, labelled with who did it and what. */
  as<T>(
    player: string | undefined,
    text: string,
    change: () => T,
    commands: readonly Command[] = [],
  ): T {
    const agent = player === AGENT_PLAYER;
    const first = player !== undefined && !this.seen.has(player);
    if (player) this.seen.set(player, Date.now());
    if (first) this.broadcastPlayers();
    const motion = activities.motionOf(commands);
    if (agent) this.pace.changed(motion, this.listeners.size);
    this.activity = {
      by: agent ? 'agent' : 'person',
      ...(player ? { player, name: this.players?.get(player)?.name ?? player } : {}),
      text,
      ...(motion ? { motion } : {}),
    };
    try {
      return change();
    } finally {
      this.activity = undefined;
    }
  }

  /**
   * Checks that a player may make a command, and applies it. Stand-in ids of hidden
   * pieces are swapped for the real ones; pieces in other players' hands are out of reach.
   */
  act(player: string | undefined, command: Command): void {
    const real = resolveAliases(command, this.aliases);
    this.checkReach(real, player);
    const name = (id: string) =>
      id === player ? 'their' : `${this.players?.get(id)?.name ?? id}'s`;
    this.as(player, activities.activityText(real, name), () => this.engine.dispatch(real, player), [
      real,
    ]);
  }

  /** Throws when a command names a piece out of the player's reach, or an unknown player. */
  checkReach(command: unknown, player: string | undefined): void {
    checkReach(this.engine.state, this.players, command, player);
    checkSeating(this.engine.state, this.players, command, player);
  }

  /** Who is at this table: everyone watching, holding pieces, or who has acted here, and `also`. */
  roster(also: Iterable<string> = []): PlayerInfo[] {
    const ids = [...this.listeners.values(), ...this.seen.keys(), ...also];
    ids.push(...Object.keys(handCounts(this.engine.state)));
    return rosterOf(ids, new Set(this.listeners.values()), this.seen, this.players);
  }

  /** Tells everyone watching who is at the table, for example after someone renamed. */
  broadcastPlayers(): void {
    const players = this.roster();
    for (const [listener, viewer] of this.listeners) {
      listener({ type: 'players', players, ...(viewer ? { you: viewer } : {}) });
    }
  }

  /**
   * Asks the watching browsers to render the whole of a surface (the Centre unless
   * named), and resolves with the first PNG back.
   */
  requestSnapshot(surface?: string, timeoutMs = 10_000): Promise<Buffer> {
    if (surface !== undefined && !hasSurface(this.engine.state, surface))
      return Promise.reject(new SnapshotError(`There is no surface "${surface}".`));
    return this.pictures.request(
      (id) => ({ type: 'snapshot-request', id, ...(surface === undefined ? {} : { surface }) }),
      timeoutMs,
    );
  }

  /** Asks a watching browser to draw one component, and resolves with the PNG. */
  requestRender(component: RenderRequest, timeoutMs = 10_000): Promise<Buffer> {
    return this.pictures.request((id) => ({ type: 'render-request', id, component }), timeoutMs);
  }

  /** The prompts one player has still to answer. */
  promptsMessage(viewer: string | undefined): ServerMessage {
    const prompts = this.prompts.waitingFor(viewer);
    return {
      type: 'prompts',
      prompts: viewer
        ? prompts.map((p) => promptAsSeenBy(p, this.engine.state, viewer, this.aliases))
        : [],
    };
  }

  /** Sends the players named their prompts, when they have some or just had some. */
  private sendPrompts(players: readonly string[]): void {
    for (const [listener, viewer] of this.listeners) {
      if (viewer && players.includes(viewer)) listener(this.promptsMessage(viewer));
    }
  }

  /**
   * Applies a client message from a player (or a spectator, who can reach no hand).
   * Returns a reply for the sender only: an error, `done` for a command with a request id, or nothing.
   */
  handle(message: ClientMessage | null, player?: string): ServerMessage | undefined {
    if (message === null || typeof message !== 'object') {
      return { type: 'error', message: 'Messages must be JSON objects with a "type".' };
    }
    try {
      switch (message.type) {
        case 'command':
          this.act(player, message.command);
          return message.requestId ? { type: 'done', requestId: message.requestId } : undefined;
        case 'undo':
          this.as(player, 'undid their last change', () => this.engine.undo(player));
          return undefined;
        case 'redo':
          this.as(player, 'redid their change', () => this.engine.redo(player));
          return undefined;
        case 'reset':
          this.as(player, 'started a new table', () => this.reset(message, player));
          return undefined;
        case 'snapshot':
          // Only the host's answers reach the agent; see `PictureRequests`.
          if (isHost(this.players, player))
            this.pictures.answer(message.id, message.png, message.error);
          return undefined;
        case 'answer':
          if (!player) throw new PromptError('Join the table to answer.');
          this.prompts.answer(player, message.prompt, resolveAliases(message.answer, this.aliases));
          return undefined;
        case 'note':
          this.playtests.note(player, message.text, resolveAliases(message.about, this.aliases));
          return undefined;
        case 'point':
          this.pointing.point(player, message, this.engine.state);
          return undefined;
        case 'look':
        case 'stop-looking':
          this.looking.handle(player, message, this.engine.state, this.aliases);
          return undefined;
        default:
          return {
            type: 'error',
            message: `Unknown message type "${(message as { type: string }).type}".`,
          };
      }
    } catch (err) {
      // Commands never change state when they throw, so any error is safe to report and move on.
      return errorReply(err, message.type === 'command' ? message.requestId : undefined);
    }
  }

  /**
   * Replaces the table with a fresh one from the project files, as one undoable step.
   * Uses the setup the table was made from unless another (or `false`, for none) is
   * given. Players sitting at a seat the new table also has stay seated there.
   */
  reset(again: NewTableOptions, player?: string): void {
    this.engine.replace(startOver(this.engine.state, this.project, again), player);
  }

  /**
   * Sends every change to a listener, as the table looks to `viewer`. Watching
   * players show as online to the others while they are subscribed.
   */
  subscribe(listener: Listener, viewer?: string): () => void {
    if (viewer && !this.isWatching(viewer)) this.events.push({ kind: 'joined', player: viewer });
    this.listeners.set(listener, viewer);
    if (viewer) this.seen.set(viewer, this.seen.get(viewer) ?? 0);
    this.broadcastPlayers();
    return () => {
      this.listeners.delete(listener);
      this.lastActive = Date.now();
      // A player may have the table open in several tabs; they leave with the last.
      if (viewer && !this.isWatching(viewer)) {
        this.events.push({ kind: 'left', player: viewer });
        this.looking.stop(viewer);
      }
      this.broadcastPlayers();
    };
  }

  /** Notes that someone has just asked for this table, so it is not idle for a while. */
  touch(): this {
    this.lastActive = Date.now();
    return this;
  }

  /**
   * How long, in milliseconds, nothing has happened at this table, or undefined while
   * someone is watching it, a playtest is recording or a prompt waits for an answer.
   */
  idleFor(now: number): number | undefined {
    const watched = this.listeners.size > 0;
    const busy = watched || this.playtests.current !== undefined || this.prompts.anyOpen();
    return busy ? undefined : now - this.lastActive;
  }

  /** The players watching who have prompts still to answer. */
  private playersWaiting(): string[] {
    return [...this.listeners.values()].filter(
      (v): v is string => this.prompts.waitingFor(v).length > 0,
    );
  }

  private isWatching(player: string): boolean {
    return [...this.listeners.values()].includes(player);
  }

  private broadcast(message: ServerMessage): void {
    for (const listener of this.listeners.keys()) listener(message);
  }

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(), this.saveDelayMs);
  }

  /** Writes the table, and the prompts still open beside it, now. */
  save(): Promise<void> {
    clearTimeout(this.saveTimer);
    const state = this.engine.state;
    const open = this.prompts.saved();
    this.saving = this.saving.then(() => writeTable(this.project, this.tableName, state, open));
    return this.saving;
  }

  /** Closes the table, saved. `movedTo` tells everyone at it the table's new name. */
  async close(movedTo?: string): Promise<void> {
    this.pictures.cancelAll(movedTo ? 'The table was renamed.' : 'The server is stopping.');
    this.prompts.dispose();
    this.events.close();
    await this.playtests.close();
    await this.save();
    if (movedTo) this.broadcast({ type: 'moved', table: movedTo });
    this.listeners.clear();
  }
}

/** A project's id in its workspace: the name of its folder. */
export function projectId(project: ResolvedProject): string {
  return path.basename(project.dir);
}
