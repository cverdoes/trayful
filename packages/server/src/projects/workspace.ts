import { existsSync, watch, type FSWatcher } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { NewTableOptions } from '@trayful/core';
import {
  formatDiagnostic,
  loadProject,
  MANIFEST_FILE,
  slugify,
  type Diagnostic,
  type ResolvedProject,
} from '@trayful/formats';
import { createProjectFolder, type NewProjectOptions } from './starter.js';
import { closeIdleTables } from './idle.js';
import { adoptPlayers, markBase, projectDirs, resolveBase } from './base.js';
import { FilePlayerStore, Players, type Player, type PlayerStore } from '../play/players.js';
import { ProjectLoadError, TableSession, tableFile } from '../play/session.js';
import { projectFingerprint, unwatched } from '../play/projectFiles.js';
import type { GitVersion, Playtest } from '../play/playtest.js';
import { PlaytestReplays } from '../play/playtestReplay.js';
import { checkTableName, copyTableFile, promptsFile, PROMPTS_SUFFIX } from '../play/tableFiles.js';
import { checkLimits, noLimits, type Limits } from '../play/limits.js';

/** One project folder in the workspace. */
export interface ProjectEntry {
  /** The folder name, used to address the project. */
  id: string;
  dir: string;
  /** The loaded project, or the last version that loaded cleanly. */
  project?: ResolvedProject;
  /** Errors from the latest load; empty when the files are fine. */
  problems: string[];
  /** The same errors, with the file and the place in it of each. */
  errors: Diagnostic[];
  /** Increases with every successful reload. */
  version: number;
}

/** What tools and routes say before a workspace that started empty has any projects. */
export const NO_PROJECT_YET =
  'Trayful has no project yet. Connect a repository first: on the page in the browser, or with connect_repository.';

export interface WorkspaceOptions {
  /** Reload projects when their files change. Default true. */
  watch?: boolean;
  saveDelayMs?: number;
  /** Hold each agent change until people watching have seen it play out. Default true. */
  agentPace?: boolean;
  /** Where players are kept. Default: `.trayful/players.json` in the base folder. */
  playerStore?: PlayerStore;
  /** What to call the host. Default: the account running the server. */
  hostName?: string;
  /**
   * Called with a new project's id before its folder is written, such as for a
   * git-backed Trayful to check the folder out.
   */
  beforeNewProject?: (id: string) => Promise<void>;
  /** Where a project's files stand in git, for a git-backed Trayful to stamp playtests. */
  gitVersion?: (projectId: string) => Promise<GitVersion | undefined>;
}

/** Which project and table to open first, and how to make the table if it is new. */
export interface OpenOptions extends WorkspaceOptions {
  project?: string;
  table?: string;
  seed?: number;
  setup?: string | false;
  players?: number;
}

const DEFAULT_TABLE = 'table-1';

/**
 * The projects Trayful serves and their open tables. The root is a base folder whose
 * sub-folders are the projects; started on one project's folder, the base is the
 * folder it is in. Files are watched, so edits show up on open tables at once, and a
 * project folder that appears in the base joins the workspace.
 */
export class Workspace {
  private entries = new Map<string, ProjectEntry>();
  private sessions = new Map<string, TableSession>();
  private opening = new Map<string, Promise<TableSession>>();
  private watchers: FSWatcher[] = [];
  private timers = new Map<string, NodeJS.Timeout>();
  private listeners = new Set<(entry: ProjectEntry) => void>();
  private attachListeners = new Set<() => void>();
  private activeTable: TableSession | undefined;
  /** How far this workspace may grow; see `Limits`. The server sets them with its space. */
  limits: Limits = noLimits;
  private rootDir = '';
  private watched = new Set<string>();
  private notesNow: string[] = [];
  /** Finished playtests replayed step by step, for the host. */
  readonly replays = new PlaytestReplays(() => this.limits);

  private constructor(
    private readonly options: WorkspaceOptions,
    /** Everyone who has played here, shared by all tables. */
    readonly players: Players,
  ) {}

  /** The base folder the projects are in. Empty until attached. */
  get root(): string {
    return this.rootDir;
  }

  /** What the person should know about how this workspace was opened, such as moved files. */
  get notes(): readonly string[] {
    return this.notesNow;
  }

  /** The table agents play on unless they open another. */
  get active(): TableSession {
    if (!this.activeTable) throw new ProjectLoadError(NO_PROJECT_YET);
    return this.activeTable;
  }

  set active(session: TableSession) {
    this.activeTable = session;
  }

  /** Whether a project is open yet. Only a workspace started empty has none. */
  get ready(): boolean {
    return this.activeTable !== undefined;
  }

  /** Opens a base folder of projects, or one project's folder and the projects beside it. */
  static async open(dir: string, options: OpenOptions = {}): Promise<Workspace> {
    const { base, project } = resolveBase(dir, options.project);
    const notes: string[] = [];
    // Only a folder that has projects becomes a base; starting anywhere else fails below.
    if (!options.playerStore && (await projectDirs(base)).length > 0) {
      await markBase(base);
      const note = project ? await adoptPlayers(base, project) : undefined;
      if (note) notes.push(note);
    }
    const store = options.playerStore ?? FilePlayerStore.in(base);
    const players = await Players.open(store, options.hostName);
    const workspace = new Workspace(options, players);
    workspace.notesNow = notes;
    await workspace.attach(base, { ...options, project });
    return workspace;
  }

  /**
   * A workspace with no projects yet, such as a server waiting to be pointed at a
   * repository. Tools and routes that need a table say so until `attach` gives it one.
   */
  static async empty(options: WorkspaceOptions & { playerStore: PlayerStore }): Promise<Workspace> {
    return new Workspace(options, await Players.open(options.playerStore, options.hostName));
  }

  /**
   * Loads the projects in `root` and opens the first table. A workspace is attached
   * once: `open` does it, or a later call on an `empty` one.
   */
  async attach(dir: string, options: OpenOptions = {}): Promise<void> {
    if (this.activeTable) throw new ProjectLoadError('Trayful already has its projects.');
    const { base: root, project } = resolveBase(dir, options.project);
    for (const projectDir of await projectDirs(root)) {
      await this.load(path.basename(projectDir), projectDir);
    }

    const entries = this.projects();
    if (entries.length === 0) {
      throw new ProjectLoadError(
        `No Trayful project in the folder "${path.basename(root)}": none of its folders has a ${MANIFEST_FILE}. ` +
          'Start one with `trayful new <folder>`.',
      );
    }
    const wanted = project ?? entries.find((e) => e.project)?.id ?? entries[0]!.id;
    const entry = this.entry(wanted);
    if (!entry.project) {
      throw new ProjectLoadError(
        `The project "${entry.id}" has errors:\n  ${entry.problems.join('\n  ')}`,
      );
    }
    this.rootDir = root;
    this.activeTable = await this.table(entry.id, options.table ?? DEFAULT_TABLE, {
      seed: options.seed,
      setup: options.setup,
      players: options.players,
    });
    if (this.options.watch ?? true) this.watchAll();
    for (const listener of this.attachListeners) listener();
  }

  /** Called once projects are attached to a workspace that started empty. */
  onAttach(listener: () => void): void {
    this.attachListeners.add(listener);
  }

  /** Every project, sorted by id. */
  projects(): ProjectEntry[] {
    return [...this.entries.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  entry(id: string = this.active.projectId): ProjectEntry {
    const entry = this.entries.get(id);
    if (!entry) {
      const known = [...this.entries.keys()].join(', ');
      throw new ProjectLoadError(`No project "${id}". Projects: ${known}.`);
    }
    return entry;
  }

  /** A loaded project, or an error naming its problems. */
  project(id?: string): ResolvedProject {
    const entry = this.entry(id);
    if (!entry.project) {
      throw new ProjectLoadError(
        `The project "${entry.id}" has errors:\n  ${entry.problems.join('\n  ')}`,
      );
    }
    return entry.project;
  }

  /** Opens a table, creating it from the project (and its setup) if it does not exist yet. */
  async table(
    projectId: string,
    name: string,
    options: NewTableOptions & { create?: boolean } = {},
  ): Promise<TableSession> {
    checkTableName(name);
    const key = `${projectId}/${name}`;
    const open = this.sessions.get(key);
    // Whoever asks has not started to watch yet, so a cleanup meanwhile must not close it.
    if (open) return open.touch();
    // A page asks for its table over HTTP and the socket at once; open it only once.
    const pending = this.opening.get(key);
    if (pending) return pending;
    return this.opened(key, this.openTable(projectId, this.project(projectId), name, options));
  }

  /** Keeps a table being opened where others asking for it meanwhile wait for it. */
  private async opened(key: string, opening: Promise<TableSession>): Promise<TableSession> {
    this.opening.set(key, opening);
    try {
      const session = await opening;
      this.sessions.set(key, session);
      return session;
    } finally {
      this.opening.delete(key);
    }
  }

  /** Refuses a new name for a table when the project has a table of that name. */
  private refuseTaken(projectId: string, project: ResolvedProject, name: string): void {
    const key = `${projectId}/${name}`;
    if (existsSync(tableFile(project, name)) || this.sessions.has(key) || this.opening.has(key)) {
      throw new ProjectLoadError(`Project "${projectId}" already has a table "${name}".`);
    }
  }

  /** Opens a table from its file, or makes it when it is new and the limits allow. */
  private async openTable(
    projectId: string,
    project: ResolvedProject,
    name: string,
    options: NewTableOptions & { create?: boolean },
  ): Promise<TableSession> {
    if (!existsSync(tableFile(project, name))) {
      if (options.create === false) {
        throw new ProjectLoadError(`Project "${projectId}" has no table "${name}".`);
      }
      await checkLimits(this.limits, { kind: 'table', project: projectId });
    }
    const session = await TableSession.create(project, name, {
      seed: options.seed,
      setup: options.setup,
      playerCount: options.players,
      saveDelayMs: this.options.saveDelayMs,
      agentPace: this.options.agentPace,
      version: this.entry(projectId).version,
      players: this.players,
    });
    // A playtest that was running when the server stopped goes on.
    await session.playtests.resume();
    return session;
  }

  /** Saved and open tables of a project, sorted by name. */
  async tables(projectId: string): Promise<string[]> {
    const entry = this.entry(projectId);
    const names = new Set<string>();
    try {
      for (const file of await readdir(path.join(entry.dir, 'tables'))) {
        // Open prompts are kept beside a table, in `<name>.prompts.json`.
        if (file.endsWith('.json') && !file.endsWith(PROMPTS_SUFFIX)) {
          names.add(file.slice(0, -'.json'.length));
        }
      }
    } catch {
      // No tables folder yet.
    }
    for (const key of this.sessions.keys()) {
      const [p, t] = key.split('/');
      if (p === projectId) names.add(t!);
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  }

  /** Copies a table under a new name, so a game can branch. */
  async duplicateTable(projectId: string, from: string, to: string): Promise<TableSession> {
    checkTableName(to);
    const project = this.project(projectId);
    this.refuseTaken(projectId, project, to);
    await checkLimits(this.limits, { kind: 'table', project: projectId });
    await (await this.table(projectId, from, { create: false })).save();
    await copyTableFile(project, from, to);
    return this.table(projectId, to, { create: false });
  }

  /**
   * Gives a table a new name, with its invite and the guests let into it. Everyone at
   * it is told the new name; a page asking for it meanwhile waits for the move.
   */
  async renameTable(projectId: string, from: string, to: string): Promise<TableSession> {
    checkTableName(to);
    const project = this.project(projectId);
    const open = this.sessions.get(`${projectId}/${from}`);
    if (!open && !existsSync(tableFile(project, from))) {
      throw new ProjectLoadError(`Project "${projectId}" has no table "${from}".`);
    }
    this.refuseTaken(projectId, project, to);
    // A playtest's log names its table, so a running one would be lost on the way.
    if (open?.playtests.current) {
      throw new ProjectLoadError(`End the playtest at "${from}" before renaming it.`);
    }
    return this.opened(`${projectId}/${to}`, this.moveTable(projectId, from, to));
  }

  private async moveTable(projectId: string, from: string, to: string): Promise<TableSession> {
    const project = this.project(projectId);
    const key = `${projectId}/${from}`;
    const open = this.sessions.get(key);
    const wasActive = open !== undefined && open === this.activeTable;
    if (open) {
      await open.close(to);
      this.sessions.delete(key);
    }
    await copyTableFile(project, from, to, { move: true });
    await this.players.renameTable(projectId, from, to);
    const session = await this.openTable(projectId, project, to, { create: false });
    if (wasActive) this.activeTable = session;
    return session;
  }

  /** Deletes a saved table. The table agents are playing on cannot be deleted. */
  async deleteTable(projectId: string, name: string): Promise<void> {
    const key = `${projectId}/${name}`;
    const session = this.sessions.get(key);
    if (session === this.active) {
      throw new ProjectLoadError(
        `"${name}" is the table agents are playing on; open another table first.`,
      );
    }
    const project = this.project(projectId);
    if (!session && !existsSync(tableFile(project, name))) {
      throw new ProjectLoadError(`Project "${projectId}" has no table "${name}".`);
    }
    if (session) {
      // A playtest's log stays, finished, when its table goes.
      if (session.playtests.current) await session.playtests.end();
      await session.close();
      this.sessions.delete(key);
    }
    await rm(tableFile(project, name), { force: true });
    await rm(promptsFile(project, name), { force: true });
  }

  /** Starts recording a playtest at an open table, if the limits allow it. */
  async startPlaytest(session: TableSession, by?: string): Promise<Playtest> {
    const { projectId, tableName } = session;
    await checkLimits(this.limits, { kind: 'playtest', project: projectId, table: tableName });
    return session.playtests.start({ by, git: await this.options.gitVersion?.(projectId) });
  }

  /** Makes a new project from the starter template, or an empty one, in a new folder of the base. */
  async createProject(name: string, options: NewProjectOptions = {}): Promise<ProjectEntry> {
    const id = slugify(name);
    if (!id) throw new ProjectLoadError(`"${name}" does not make a usable folder name.`);
    const dir = path.join(this.root, id);
    if (existsSync(dir)) throw new ProjectLoadError(`There is already a folder "${id}".`);
    await checkLimits(this.limits, { kind: 'project' });
    await this.options.beforeNewProject?.(id);
    await createProjectFolder(dir, name, options);
    const entry = await this.load(id, dir);
    if (this.options.watch ?? true) this.watch(entry);
    return entry;
  }

  /** Reloads a project's files, updating its open tables. Returns the problems, if any. */
  async reload(projectId: string): Promise<string[]> {
    const entry = this.entry(projectId);
    await this.load(entry.id, entry.dir);
    return entry.problems;
  }

  /** Saves every open table now, rather than after the usual short wait. */
  async saveAll(): Promise<void> {
    for (const session of this.sessions.values()) await session.save();
  }

  /** Reloads every project, such as after new commits came in from a repository. */
  async reloadAll(): Promise<void> {
    for (const entry of this.projects()) await this.load(entry.id, entry.dir);
    await this.rescan();
  }

  /** Takes in project folders that appeared in the base since it was opened. Returns them. */
  async rescan(): Promise<ProjectEntry[]> {
    const added: ProjectEntry[] = [];
    // A workspace that started empty has no base folder to look in yet.
    if (!this.rootDir) return added;
    for (const dir of await projectDirs(this.rootDir)) {
      const id = path.basename(dir);
      if (this.entries.has(id)) continue;
      const entry = await this.load(id, dir);
      if (this.options.watch ?? true) this.watch(entry);
      added.push(entry);
    }
    return added;
  }

  /** Renames a player, and shows the new name at every open table. */
  async renamePlayer(id: string, name: string): Promise<Player> {
    const player = await this.players.rename(id, name);
    for (const session of this.sessions.values()) session.broadcastPlayers();
    return player;
  }

  /** Sends an engine away from every table it was let into. */
  async dismissEngine(id: string): Promise<void> {
    await this.players.dismiss(id);
    for (const session of this.sessions.values()) session.broadcastPlayers();
  }

  /** Called after every reload, with the project's new state. */
  onReload(listener: (entry: ProjectEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Closes the open tables nobody has watched or changed for `idleMs`, except the one
   * agents play on, to give back their memory. They open again from their files when
   * asked for. Nothing calls this by itself: a server of many spaces does, now and then.
   */
  closeIdleTables(idleMs: number, now = Date.now()): Promise<void> {
    return closeIdleTables(this.sessions, this.activeTable, idleMs, now);
  }

  async close(): Promise<void> {
    for (const watcher of this.watchers) watcher.close();
    for (const timer of this.timers.values()) clearTimeout(timer);
    for (const session of this.sessions.values()) await session.close();
  }

  // -------------------------------------------------------------------------

  private async load(id: string, dir: string): Promise<ProjectEntry> {
    const sessions = () =>
      [...this.sessions.entries()].filter(([key]) => key.startsWith(`${id}/`)).map(([, s]) => s);
    // Read before the files are loaded, so a file saved in between gives a fingerprint
    // older than the components, and the next reload records the change again. Only a
    // playtest needs it, and it reads every image of the project.
    const fingerprint = sessions().some((s) => s.playtests.current)
      ? await projectFingerprint(dir)
      : undefined;
    const { project, diagnostics } = await loadProject(dir);
    const entry = this.entries.get(id) ?? { id, dir, problems: [], errors: [], version: 0 };
    this.entries.set(id, entry);
    entry.errors = diagnostics.filter((d) => d.severity === 'error');
    entry.problems = entry.errors.map(formatDiagnostic);
    if (project) {
      entry.project = project;
      entry.version++;
      for (const session of sessions()) session.setProject(project, entry.version, fingerprint);
    } else {
      for (const session of sessions()) session.reportProblems(entry.problems);
    }
    for (const listener of this.listeners) listener(entry);
    return entry;
  }

  private watchAll(): void {
    for (const entry of this.entries.values()) this.watch(entry);
    this.watchBase();
  }

  /** Watches the base itself, one level deep, for project folders that are added. */
  private watchBase(): void {
    const key = '\u0000base';
    try {
      const watcher = watch(this.rootDir, (_event, file) => {
        if (file?.startsWith('.')) return;
        clearTimeout(this.timers.get(key));
        this.timers.set(
          key,
          setTimeout(() => void this.rescan().catch(() => undefined), 150),
        );
      });
      this.watchers.push(watcher);
    } catch {
      // As for projects: without watching, new folders show up after a restart.
    }
  }

  private watch(entry: ProjectEntry): void {
    // A folder made by New project can also be found by the base's watcher first.
    if (this.watched.has(entry.id)) return;
    this.watched.add(entry.id);
    try {
      const watcher = watch(entry.dir, { recursive: true }, (_event, file) => {
        if (file && unwatched(file)) return;
        // Editors often write a file in several steps; reload once they settle.
        clearTimeout(this.timers.get(entry.id));
        this.timers.set(
          entry.id,
          setTimeout(() => void this.load(entry.id, entry.dir), 150),
        );
      });
      this.watchers.push(watcher);
    } catch {
      // Watching is a convenience; without it, people reload by restarting.
    }
  }
}
