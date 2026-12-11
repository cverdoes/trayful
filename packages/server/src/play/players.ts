import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { byCodeUnit, slugify } from '@trayful/formats';

/** Someone at the table: a person in a browser, or an agent over MCP. */
export interface Player {
  /** Lowercase letters, digits and dashes; used in `hand:<id>` targets. */
  id: string;
  name: string;
  color: string;
  kind: 'person' | 'agent';
  /**
   * The host runs the server; guests joined through an invite link; engines are
   * programs that knocked and the host let in.
   */
  role: 'host' | 'guest' | 'agent' | 'engine';
}

interface StoredPlayer extends Player {
  /**
   * Fingerprints of the secrets that prove this player, one per browser they signed in
   * from, newest last. Coming back on a new address adds one rather than replacing them.
   */
  secretHashes: string[];
  /** A return link the host made: a one-time way back in to one table. */
  comeBack?: { hash: string; project: string; table: string };
  /** Tables a guest was invited to, or an engine let into, as `project/table`. */
  tables?: string[];
  /** Tables where an engine was let see everything, every hand included. */
  fullView?: string[];
}

/** An invite to one table. Anyone holding its token may join that table as a guest. */
export interface Invite {
  token: string;
  project: string;
  table: string;
}

/** The players a table may name. A workspace hands its `Players` registry here. */
export interface PlayerDirectory {
  get(id: string): Player | undefined;
  /** Whether a player was let see everything at a table, as `project/table`. */
  seesEverything?(id: string, table: string): boolean;
}

/** Whether a player is the host. A table without a player directory has no guests. */
export function isHost(players: PlayerDirectory | undefined, player: string | undefined): boolean {
  if (!players) return true;
  return player !== undefined && players.get(player)?.role === 'host';
}

/** Everything the registry keeps between runs. */
export interface PlayersData {
  invites: Invite[];
  players: StoredPlayer[];
}

/** How a table is named in invites and grants: `project/table`. */
export function tableKey(project: string, table: string): string {
  return `${project}/${table}`;
}

/**
 * Where players are kept. The file store suits one person's computer; a hosted
 * service would keep them in a database behind the same two calls.
 */
export interface PlayerStore {
  load(): Promise<PlayersData | undefined>;
  save(data: PlayersData): Promise<void>;
}

/** Keeps players in `<root>/.trayful/players.json`. */
export class FilePlayerStore implements PlayerStore {
  constructor(readonly file: string) {}

  static in(root: string): FilePlayerStore {
    return new FilePlayerStore(path.join(root, '.trayful', 'players.json'));
  }

  async load(): Promise<PlayersData | undefined> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as PlayersData;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw err;
    }
  }

  async save(data: PlayersData): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
    await rename(tmp, this.file);
  }
}

export class MemoryPlayerStore implements PlayerStore {
  private data: PlayersData | undefined;
  load() {
    return Promise.resolve(this.data && structuredClone(this.data));
  }
  save(data: PlayersData) {
    this.data = structuredClone(data);
    return Promise.resolve();
  }
}

// Bright enough to read on the dark toolbar.
const COLORS = [
  '#e4572e',
  '#4ea8de',
  '#17bebb',
  '#ffc914',
  '#76b041',
  '#c77dff',
  '#f18f01',
  '#adb5bd',
];
/** Agents in colours of their own, apart from the people's. */
const AGENT_COLORS = ['#d97757', '#9b5de5', '#00bbf9', '#f15bb5', '#00f5d4', '#fee440'];
const MAX_NAME = 40;
/** Engines are drawn in a quiet grey, apart from the people's colours. */
const ENGINE_COLOR = '#8d99ae';
/** How many browsers a player stays signed in on; coming back on one more forgets the oldest. */
const MAX_SECRETS = 5;
/** Splits a player id from the secret in a return link; ids and secrets never hold one. */
const RETURN_SEPARATOR = '.';

export class PlayerError extends Error {}

/** The players of a workspace, and the secrets that prove who is who. */
export class Players {
  private hosting: Promise<Player> | undefined;

  private constructor(
    private data: PlayersData,
    private readonly store: PlayerStore,
    private readonly hostName: string | undefined,
  ) {}

  /**
   * The players kept in a store. `hostName` names the host when they first join; left
   * out or empty, the host is named after the account running the server.
   */
  static async open(store: PlayerStore, hostName?: string): Promise<Players> {
    // Files written before invites were per table have no `invites` list.
    const data: PlayersData = { invites: [], players: [], ...(await store.load()) };
    // Before invites were per table there was one for every table; it no longer works.
    delete (data as { invite?: string }).invite;
    for (const player of data.players) fromOneSecret(player);
    const players = new Players(data, store, hostName);
    await store.save(data);
    return players;
  }

  /** The invite to a table, made the first time it is asked for. `renew` replaces it. */
  async invite(project: string, table: string, renew = false): Promise<Invite> {
    let invite = this.data.invites.find((i) => i.project === project && i.table === table);
    if (invite && !renew) return invite;
    if (invite) this.data.invites.splice(this.data.invites.indexOf(invite), 1);
    invite = { token: secret(16), project, table };
    this.data.invites.push(invite);
    await this.store.save(this.data);
    return invite;
  }

  /**
   * Moves everything that names a table over to its new name: its invite, the guests
   * and engines let into it, and return links to it. Whatever named the new name
   * before, such as the invite of a table deleted earlier, goes.
   */
  async renameTable(project: string, from: string, to: string): Promise<void> {
    const [was, now] = [tableKey(project, from), tableKey(project, to)];
    const moved = (keys: string[] | undefined) =>
      keys
        ?.filter((key) => key !== now)
        .map((key) => (key === was ? now : key))
        .sort(byCodeUnit);
    this.data.invites = this.data.invites
      .filter((i) => i.project !== project || i.table !== to)
      .map((i) => (i.project === project && i.table === from ? { ...i, table: to } : i));
    for (const player of this.data.players) {
      if (player.tables) player.tables = moved(player.tables);
      if (player.fullView) player.fullView = moved(player.fullView);
      if (player.comeBack?.project === project && player.comeBack.table === from) {
        player.comeBack = { ...player.comeBack, table: to };
      }
    }
    await this.store.save(this.data);
  }

  /** The invite a token belongs to, if it is still valid. */
  byToken(token: string): Invite | undefined {
    return token ? this.data.invites.find((i) => i.token === token) : undefined;
  }

  /** Lets a player into a table from now on, even if its invite is renewed. */
  async grant(id: string, keys: Iterable<string>): Promise<void> {
    const player = this.data.players.find((p) => p.id === id);
    if (!player) return;
    const tables = new Set([...(player.tables ?? []), ...keys]);
    if (tables.size === (player.tables?.length ?? 0)) return;
    player.tables = [...tables].sort(byCodeUnit);
    await this.store.save(this.data);
  }

  /** The tables a player was invited to, as `project/table`. */
  tablesOf(id: string): string[] {
    return this.data.players.find((p) => p.id === id)?.tables ?? [];
  }

  /** The guests invited to any of these tables, as `project/table`, who may come back as themselves. */
  guestsOf(tables: ReadonlySet<string>): Player[] {
    return this.data.players
      .filter((p) => p.role === 'guest' && p.tables?.some((t) => tables.has(t)))
      .map(publicPlayer);
  }

  /**
   * Signs a guest in on one more browser, such as when they come back on a new address,
   * and returns the secret it proves them with. Their other browsers stay signed in.
   */
  async welcomeBack(id: string): Promise<string> {
    const player = this.data.players.find((p) => p.id === id);
    if (player?.role !== 'guest') throw new PlayerError(`No guest "${id}".`);
    const key = secret(24);
    player.secretHashes = [...player.secretHashes, hash(key)].slice(-MAX_SECRETS);
    await this.store.save(this.data);
    return key;
  }

  /** Makes a one-time link token that signs a guest back in to a table. A newer one replaces it. */
  async returnToken(id: string, project: string, table: string): Promise<string> {
    const player = this.data.players.find((p) => p.id === id);
    if (player?.role !== 'guest') throw new PlayerError(`No guest "${id}".`);
    const key = secret(24);
    player.comeBack = { hash: hash(key), project, table };
    await this.store.save(this.data);
    return `${id}${RETURN_SEPARATOR}${key}`;
  }

  /**
   * Uses up a return link token: the guest it belongs to, signed in on this browser with
   * a new secret, and the table it leads to. Nothing when it was used or replaced.
   */
  async useReturnToken(
    token: string,
  ): Promise<{ player: Player; secret: string; project: string; table: string } | undefined> {
    const at = token.indexOf(RETURN_SEPARATOR);
    const player = this.data.players.find((p) => p.id === token.slice(0, at));
    const comeBack = player?.comeBack;
    if (at < 0 || !comeBack || !sameHash(comeBack.hash, token.slice(at + 1))) return undefined;
    delete player.comeBack;
    const key = await this.welcomeBack(player.id);
    const { project, table } = comeBack;
    return { player: publicPlayer(player), secret: key, project, table };
  }

  list(): Player[] {
    return this.data.players.map(publicPlayer);
  }

  get(id: string): Player | undefined {
    const player = this.data.players.find((p) => p.id === id);
    return player && publicPlayer(player);
  }

  /** Adds a player and returns the secret they prove themselves with from now on. */
  join(name: string, role: 'host' | 'guest'): Promise<{ player: Player; secret: string }> {
    const people = this.data.players.filter((p) => p.kind === 'person').length;
    return this.add(name, { kind: 'person', role, color: COLORS[people % COLORS.length]! });
  }

  /**
   * Adds an engine the host let into one table, maybe seeing everything there, and
   * returns the secret it connects with.
   */
  admitEngine(
    name: string,
    table: string,
    full: boolean,
  ): Promise<{ player: Player; secret: string }> {
    const extra = { tables: [table], ...(full ? { fullView: [table] } : {}) };
    return this.add(name, { kind: 'agent', role: 'engine', color: ENGINE_COLOR, ...extra });
  }

  /**
   * The agent going by a name, as it introduced itself over MCP: the one that went by
   * it before, so an agent that comes back gets its hand and seat back, or a new one.
   * Agents prove nothing with a secret; only the host's own agents reach MCP.
   */
  async agent(name: string): Promise<Player> {
    const clean = cleanName(name);
    const same = (p: StoredPlayer) =>
      p.role === 'agent' && p.name.toLocaleLowerCase() === clean.toLocaleLowerCase();
    const known = this.data.players.find(same);
    if (known) return publicPlayer(known);
    const agents = this.data.players.filter((p) => p.role === 'agent').length;
    const stored: StoredPlayer = {
      id: this.freeId(clean, 'agent'),
      name: clean,
      color: AGENT_COLORS[agents % AGENT_COLORS.length]!,
      kind: 'agent',
      role: 'agent',
      secretHashes: [],
    };
    this.data.players.push(stored);
    await this.store.save(this.data);
    return publicPlayer(stored);
  }

  /** Whether a player was let see everything at a table, as `project/table`. */
  seesEverything(id: string, table: string): boolean {
    return this.data.players.find((p) => p.id === id)?.fullView?.includes(table) ?? false;
  }

  /** Sends an engine away for good: its secret stops working. Only engines can be. */
  async dismiss(id: string): Promise<void> {
    const at = this.data.players.findIndex((p) => p.id === id);
    if (this.data.players[at]?.role !== 'engine') throw new PlayerError(`No engine "${id}".`);
    this.data.players.splice(at, 1);
    await this.store.save(this.data);
  }

  private async add(
    name: string,
    details: Omit<StoredPlayer, 'id' | 'name' | 'secretHashes'>,
  ): Promise<{ player: Player; secret: string }> {
    const clean = cleanName(name);
    const id = this.freeId(clean, details.role);
    const key = secret(24);
    const stored: StoredPlayer = { id, name: clean, ...details, secretHashes: [hash(key)] };
    this.data.players.push(stored);
    await this.store.save(this.data);
    return { player: publicPlayer(stored), secret: key };
  }

  /** An id made from a name that no player has yet, such as `bob-2` for a second Bob. */
  private freeId(name: string, role: Player['role']): string {
    const base = slug(name) || role;
    let id = base;
    let n = 2;
    while (this.data.players.some((p) => p.id === id)) {
      id = `${base}-${n}`;
      n++;
    }
    return id;
  }

  /**
   * The person running the server. Requests from this computer act as them without a
   * cookie, so the secret made here is never handed out.
   */
  host(): Promise<Player> {
    const host = this.data.players.find((p) => p.role === 'host');
    if (host) return Promise.resolve(publicPlayer(host));
    // The page and its socket ask at the same time; make one host, not two.
    this.hosting ??= this.join(nameForHost(this.hostName), 'host').then(({ player }) => player);
    return this.hosting;
  }

  /** The player a secret belongs to, or nothing. */
  authenticate(id: string, key: string): Player | undefined {
    const player = this.data.players.find((p) => p.id === id);
    if (!player || !key) return undefined;
    return player.secretHashes.some((h) => sameHash(h, key)) ? publicPlayer(player) : undefined;
  }

  async rename(id: string, name: string): Promise<Player> {
    const player = this.data.players.find((p) => p.id === id);
    if (!player) throw new PlayerError(`No player "${id}".`);
    player.name = cleanName(name);
    await this.store.save(this.data);
    return publicPlayer(player);
  }
}

/**
 * A name for the person running the server: the one given if not empty (in a container
 * the account is not theirs), else their account on this computer.
 */
function nameForHost(given: string | undefined): string {
  const name = given?.trim();
  return asHostName(name?.length ? name : accountName());
}

function accountName(): string {
  try {
    return os.userInfo().username;
  } catch {
    // A container may run as a user with no account at all.
    return '';
  }
}

/** Capitalised, or "Host" when there is no name to go by. */
function asHostName(name: string): string {
  return name ? name[0]!.toUpperCase() + name.slice(1) : 'Host';
}

/** A name as players see it: spaces tidied, cut to length. Throws when nothing is left. */
export function cleanName(name: unknown): string {
  const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
  if (!clean) throw new PlayerError('Give a name to join with.');
  return clean;
}

/** A player id from a name: its slug, cut short so ids stay readable in URLs and logs. */
function slug(name: string): string {
  return slugify(name).slice(0, 24).replace(/-$/, '');
}

function publicPlayer({
  secretHashes: _secrets,
  tables: _tables,
  fullView: _full,
  comeBack: _comeBack,
  ...player
}: StoredPlayer): Player {
  return player;
}

/** Files written before players could sign in on several browsers keep one `secretHash`. */
function fromOneSecret(player: StoredPlayer & { secretHash?: string }): void {
  if (player.secretHash === undefined) return;
  player.secretHashes = player.secretHash ? [player.secretHash] : [];
  delete player.secretHash;
}

/** Whether a secret matches a fingerprint, in time that does not depend on how much matched. */
function sameHash(fingerprint: string, key: string): boolean {
  const a = Buffer.from(fingerprint, 'hex');
  const b = Buffer.from(hash(key), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function secret(bytes: number): string {
  return randomBytes(bytes).toString('base64url');
}

function hash(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
