// The privacy property for a whole session, checked on random games. Two tables are
// played side by side with the same moves. They differ only in two look-alike pieces
// that neither player can see, such as two cards deep in a deck, which lie in each
// other's places. Until Bo could see either one, everything the server sends Bo must
// be the same at both tables: the table, stand-in ids, what others just did, who is
// at the table and who is looking through a pile. So nothing Bo is sent depends on
// what is hidden from Bo, neither a piece's face nor its id.
import {
  backData,
  isHidden,
  type Catalog,
  type Piece,
  type ServerMessage,
  type TableState,
  type TableView,
} from '@trayful/core';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TableSession } from '../../src/play/session.js';
import {
  gameArb,
  HIDING_EXAMPLES,
  messageFor,
  moverOf,
  scratch,
  type Move,
  type Scratch,
} from './tables.js';

/** Two copies of each example, one for each of the twin tables. */
const twins = new Map<string, [Scratch, Scratch]>();
beforeAll(async () => {
  for (const example of HIDING_EXAMPLES) {
    twins.set(example, [await scratch(example), await scratch(example)]);
  }
});
afterAll(async () => {
  for (const pair of twins.values()) for (const { workspace } of pair) await workspace.close();
});

/**
 * Stand-in ids are random, so they differ between the twins without meaning anything.
 * Each is named by the order a player first saw it in, and turned back when that
 * player names it in a message of their own.
 */
class Aliases {
  private stable = new Map<string, string>();
  private actual = new Map<string, string>();

  /** A message with its stand-in ids in their stable names. */
  stabilize<T>(message: T): T {
    const text = JSON.stringify(message).replace(/hidden-[0-9a-z]+/g, (alias) => {
      if (!this.stable.has(alias)) {
        const name = `hidden-#${this.stable.size}`;
        this.stable.set(alias, name);
        this.actual.set(name, alias);
      }
      return this.stable.get(alias)!;
    });
    return JSON.parse(text) as T;
  }

  /** A value written with stable names, back in the stand-in ids this table uses. */
  unstabilize<T>(value: T): T {
    const text = JSON.stringify(value).replace(/hidden-#\d+/g, (n) => this.actual.get(n) ?? n);
    return JSON.parse(text) as T;
  }
}

/** One of the twin tables, with what each player has been sent. */
interface Twin {
  table: TableSession;
  players: [string, string];
  aliases: Map<string, Aliases>;
  heard: Map<string, ServerMessage[]>;
  /** The last table each player was shown, in stable names. */
  shown: Map<string, TableView>;
}

async function openTwin(at: Scratch, name: string, game: { seed: number; setup: boolean }) {
  const { workspace, anna, bo } = at;
  const table = await workspace.table(workspace.active.projectId, name, {
    seed: game.seed,
    setup: game.setup ? undefined : false,
  });
  return {
    table,
    players: [anna, bo],
    aliases: new Map([anna, bo].map((p) => [p, new Aliases()])),
    heard: new Map([
      [anna, []],
      [bo, []],
    ]),
    shown: new Map(),
  } satisfies Twin;
}

/** Has both players watch a twin table, sent the table first as a browser is when it connects. */
function listen(twin: Twin): void {
  for (const player of twin.players) {
    const aliases = twin.aliases.get(player)!;
    const hear = (sent: ServerMessage) => {
      const message = aliases.stabilize(sent);
      twin.heard.get(player)!.push(message);
      if (message.type === 'state') twin.shown.set(player, message.state);
    };
    hear(twin.table.stateMessage(player));
    twin.table.subscribe(hear, player);
  }
}

/** Pieces neither player can see, by the look they share: their component and their back. */
function lookAlikes(state: TableState, players: readonly string[], catalog: Catalog): Piece[][] {
  const groups = new Map<string, Piece[]>();
  for (const object of Object.values(state.objects)) {
    if (object.kind !== 'piece' || !players.every((p) => isHidden(object, p))) continue;
    const key = `${object.type} ${object.hand ?? ''} ${JSON.stringify(backData(object, catalog))}`;
    groups.set(key, [...(groups.get(key) ?? []), object]);
  }
  // Deepest in their piles first, so the game goes on longest before Bo could see them.
  const depth = (p: Piece) => {
    const pile = p.parent ? state.objects[p.parent] : undefined;
    return pile?.kind === 'stack' ? pile.items.indexOf(p.id) : Infinity;
  };
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort((x, y) => depth(x) - depth(y)));
}

/**
 * Every name of piece `a` turned into `b` and back, at any depth: as an id, a stack's
 * item, or the owner in a spot or bag such as `a/market/2`.
 */
function exchange<T>(value: T, a: string, b: string): T {
  const swap = (text: string) => {
    const [owner, ...rest] = text.split('/');
    if (owner !== a && owner !== b) return text;
    return [owner === a ? b : a, ...rest].join('/');
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return swap(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [swap(k), walk(x)]));
    }
    return v;
  };
  return walk(value) as T;
}

/** What makes one of two look-alike pieces the one it is, besides its id. */
const IDENTITY = ['data', 'marks', 'value'] as const;

/**
 * The table with two look-alike pieces in each other's places: `b` lies where `a`
 * did, in the same pile, spot or bag, and `a` where `b` did.
 */
function swapped(state: TableState, a: Piece, b: Piece): TableState {
  const moved = exchange(state, a.id, b.id);
  const withIdentityOf = (piece: Piece, of: Piece) => {
    const kept = Object.entries(piece).filter(
      ([k]) => !(IDENTITY as readonly string[]).includes(k),
    );
    const taken = IDENTITY.flatMap((k) => (of[k] === undefined ? [] : [[k, of[k]]]));
    return Object.fromEntries([...kept, ...taken]) as Piece;
  };
  const objects = { ...moved.objects };
  objects[a.id] = withIdentityOf(objects[a.id] as Piece, a);
  objects[b.id] = withIdentityOf(objects[b.id] as Piece, b);
  return { ...moved, objects };
}

/** Whether Bo could now see one of the swapped pieces, or has asked to look through its pile. */
function seenByBo(twin: Twin, ids: readonly string[], looked: ReadonlySet<string>): boolean {
  const bo = twin.players[1];
  return ids.some((id) => {
    const piece = twin.table.engine.state.objects[id];
    if (piece?.kind !== 'piece') return true;
    return !isHidden(piece, bo) || (piece.parent !== undefined && looked.has(piece.parent));
  });
}

/**
 * Plays a move at both tables, made from what its player was shown at the first. At
 * the second, the swapped pieces go by each other's ids, so a player who can see one
 * names the piece in the same place.
 */
function playBoth(
  plain: Twin,
  swap: Twin,
  move: Move,
  [a, b]: [string, string],
): string | undefined {
  const player = moverOf(move, plain.players);
  const message = messageFor(
    move,
    plain.shown.get(player)!,
    plain.table.project.types,
    plain.players,
  );
  plain.table.handle(plain.aliases.get(player)!.unstabilize(message), player);
  swap.table.handle(exchange(swap.aliases.get(player)!.unstabilize(message), a, b), player);
  return message.type === 'look' && player === plain.players[1] ? message.id : undefined;
}

let tables = 0;

describe('everything the server sends a player', () => {
  it('stays the same when only what is hidden from them is different', async () => {
    await fc.assert(
      fc.asyncProperty(
        gameArb,
        fc.constantFrom(...HIDING_EXAMPLES),
        fc.nat(),
        async (game, example, pick) => {
          const [one, other] = twins.get(example)!;
          const name = `twin-${++tables}`;
          const [plain, swap] = [
            await openTwin(one, name, game),
            await openTwin(other, name, game),
          ];
          const groups = lookAlikes(
            plain.table.engine.state,
            plain.players,
            plain.table.project.types,
          );
          fc.pre(groups.length > 0);
          const [a, b] = groups[pick % groups.length]!;
          plain.table.engine.replace(plain.table.engine.state);
          swap.table.engine.replace(swapped(swap.table.engine.state, a!, b!));
          listen(plain);
          listen(swap);

          const looked = new Set<string>();
          let compared = 0;
          for (const move of game.moves) {
            if (seenByBo(plain, [a!.id, b!.id], looked) || seenByBo(swap, [a!.id, b!.id], looked))
              break;
            compared = plain.heard.get(plain.players[1])!.length;
            const pile = playBoth(plain, swap, move, [a!.id, b!.id]);
            if (pile) looked.add(pile);
          }
          if (!seenByBo(plain, [a!.id, b!.id], looked))
            compared = plain.heard.get(plain.players[1])!.length;
          const bo = (twin: Twin) => twin.heard.get(twin.players[1])!.slice(0, compared);
          expect(bo(swap)).toEqual(bo(plain));
          await Promise.all([plain.table.close(), swap.table.close()]);
        },
      ),
      { numRuns: 40 },
    );
  });
});
