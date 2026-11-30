import type { PromptRequest } from '@trayful/core';
import { tableKey, cleanName, PlayerError, type Player, type Players } from './players.js';
import type { TableSession } from './session.js';

/** How an engine's knock ended. On `allowed` it gets the secret it connects with. */
export type KnockOutcome =
  | { status: 'allowed'; player: Player; secret: string; fullView: boolean }
  | { status: 'denied' }
  | { status: 'expired' };

/** How asking to come back as a guest ended. On `allowed` the browser gets a new secret. */
export type ComeBackOutcome =
  | { status: 'allowed'; player: Player; secret: string }
  | { status: 'denied' }
  | { status: 'expired' };

/** Thrown when a knock is turned away before the host is even asked. */
export class KnockError extends Error {}

/** How long the host has to answer, in seconds. Short enough for a tunnel to hold the request. */
const KNOCK_SECONDS = 90;
/** How many engines and guests may knock at one table at once. */
const MAX_KNOCKING = 3;
/** How long an address the host turned away waits before knocking again. */
const TURNED_AWAY_MS = 60_000;

const ALLOW = 'allow';
const FULL_VIEW = 'allow-full-view';
const DENY = 'deny';

/**
 * Engines asking to join a table, and guests asking to come back. Instead of a token
 * copied by hand, an engine knocks with a name, the host is asked with a prompt (Allow,
 * Allow with full view, Deny), and an engine let in gets its own secret. A guest whose
 * browser Trayful no longer knows asks the same way. Only the host sees knocks, one at
 * a time per address, a few at a time per table, so knocking through a tunnel cannot
 * flood them.
 */
export class Knocks {
  /** Addresses knocking now, and tables with the number knocking there. */
  private knocking = new Set<string>();
  private perTable = new Map<string, number>();
  /** Addresses the host turned away, and until when. */
  private turnedAway = new Map<string, number>();

  constructor(
    private readonly players: Players,
    private readonly now: () => number = Date.now,
  ) {}

  /** Asks the host to let an engine in, and waits for their answer. */
  async knock(session: TableSession, name: string, from: string): Promise<KnockOutcome> {
    const clean = cleanName(name);
    const table = tableKey(session.projectId, session.tableName);
    const picked = await this.askHost(session, from, {
      kind: 'choice',
      title: 'An engine knocks',
      text: `"${clean}" asks to join this table to run the game. A full view shows it every hand and face-down card.`,
      options: [
        { id: ALLOW, label: 'Allow' },
        { id: FULL_VIEW, label: 'Allow with full view' },
        { id: DENY, label: 'Deny' },
      ],
    });
    if (picked === undefined) return { status: 'expired' };
    if (picked !== ALLOW && picked !== FULL_VIEW) return { status: 'denied' };
    const full = picked === FULL_VIEW;
    const admitted = await this.players.admitEngine(clean, table, full);
    return { status: 'allowed', ...admitted, fullView: full };
  }

  /**
   * Asks the host whether someone on a browser Trayful does not know is a guest coming
   * back, such as after the table's address changed, and waits for their answer. Only the
   * host can tell, since anyone holding the invite link could type a guest's name. `from`
   * tells one asker from another, as an engine's address does for a knock.
   */
  async comeBack(session: TableSession, guest: Player, from: string): Promise<ComeBackOutcome> {
    if (guest.role !== 'guest') throw new PlayerError(`No guest "${guest.id}".`);
    const picked = await this.askHost(session, from, {
      kind: 'choice',
      title: 'Someone is back',
      text: `Someone new at this table says they are ${guest.name}, who played here before. Let them back in as ${guest.name}, with their seat and hand?`,
      options: [
        { id: ALLOW, label: `Yes, it's ${guest.name}` },
        { id: DENY, label: 'No' },
      ],
    });
    if (picked === undefined) return { status: 'expired' };
    if (picked !== ALLOW) return { status: 'denied' };
    return { status: 'allowed', player: guest, secret: await this.players.welcomeBack(guest.id) };
  }

  /**
   * Asks the host one question for someone at `from`, and waits for the option they
   * picked; nothing when they did not answer in time. Saying no makes `from` wait.
   */
  private async askHost(
    session: TableSession,
    from: string,
    question: PromptRequest,
  ): Promise<string | undefined> {
    const table = tableKey(session.projectId, session.tableName);
    this.checkMayKnock(from, table);
    const host = await this.players.host();
    this.knocking.add(from);
    this.perTable.set(table, (this.perTable.get(table) ?? 0) + 1);
    try {
      const { prompt } = session.prompts.ask(question, [host.id], 'Trayful', {
        expires: KNOCK_SECONDS,
        passing: true,
      });
      const answer = (await session.prompts.settled(prompt.id)).answers[host.id];
      const picked = Array.isArray(answer) ? String(answer[0]) : undefined;
      if (picked === DENY) this.turnedAway.set(from, this.now() + TURNED_AWAY_MS);
      return picked;
    } finally {
      this.knocking.delete(from);
      this.perTable.set(table, (this.perTable.get(table) ?? 1) - 1);
    }
  }

  private checkMayKnock(from: string, table: string): void {
    if ((this.turnedAway.get(from) ?? 0) > this.now()) {
      throw new KnockError('The host said no a moment ago. Wait a minute before knocking again.');
    }
    if (this.knocking.has(from)) {
      throw new KnockError('You are knocking already. Wait for the host to answer.');
    }
    if ((this.perTable.get(table) ?? 0) >= MAX_KNOCKING) {
      throw new KnockError('Others are knocking at this table. Try again in a minute.');
    }
  }
}
