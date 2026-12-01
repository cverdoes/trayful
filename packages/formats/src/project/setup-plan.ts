// Turns a setup for some number of players into the plain steps a table runs:
// steps repeated for each seat, values picked for the player count, and the
// surfaces of the seats in play.
import type { Problem } from '../diagnostics.js';
import type { SetupFile, SetupSeat, SetupStep, SetupSurface, Vec2 } from '../schemas/index.js';

type Place = Extract<SetupStep, { place: unknown }>;
type Deal = Extract<SetupStep, { deal: unknown }>;
type Shuffle = Extract<SetupStep, { shuffle: unknown }>;
type Runs = 'for' | 'players';

/** Where a planned step puts something: a position, or a place named by text. */
export type SetupTarget = string | Vec2;

/** A step as a table runs it: for one seat at most, with one value for the player count. */
export type PlannedStep =
  | (Omit<Place, 'at' | Runs> & { at: SetupTarget })
  | (Omit<Deal, 'deal' | Runs> & {
      deal: Omit<Deal['deal'], 'to' | 'count'> & {
        to: SetupTarget;
        count: number;
        /** The hands cards go round, one at a time to each, starting with `to`. */
        round?: string[];
      };
    })
  | Omit<Shuffle, Runs>;

/** The hand a seat holds cards in for whoever sits there, as a piece's `hand` names it. */
export function seatHand(seat: string): string {
  return `seat:${seat}`;
}

/** The seat whose hand this is, for a hand that waits at a seat. */
export function seatOfHand(hand: string): string | undefined {
  return hand.startsWith('seat:') ? hand.slice('seat:'.length) : undefined;
}

export interface PlayerRange {
  min: number;
  max: number;
}

export interface SetupPlan {
  /** How many players the table is set up for, when the setup takes a count. */
  players?: number;
  /** The seats in play, then the setup's other surfaces, in tile order. */
  surfaces: SetupSurface[];
  /** The steps to run, each with the index of the step in the file it came from. */
  steps: { step: PlannedStep; index: number }[];
  /** What keeps the setup from running for this count, at paths in the file. */
  problems: Problem[];
}

export interface PlanOptions {
  /** Default: the least the setup is for. */
  players?: number;
  /** Seats someone sits at, which stay in play before any free one. */
  taken?: ReadonlySet<string>;
}

/** How many players a setup is for, if it says: its `players`, or as many as it has seats. */
export function playerRange(setup: Pick<SetupFile, 'players' | 'seats'>): PlayerRange | undefined {
  if (typeof setup.players === 'number') return { min: setup.players, max: setup.players };
  if (setup.players) return setup.players;
  if (setup.seats?.length) return { min: setup.seats.length, max: setup.seats.length };
  return undefined;
}

/** The seats in play for a count: those taken, then the first free ones, in the order of `seats`. */
export function seatsInPlay(
  seats: readonly SetupSeat[],
  players: number,
  taken: ReadonlySet<string> = new Set(),
): SetupSeat[] {
  const chosen = new Set(seats.filter((s) => taken.has(s.id)).slice(0, players));
  for (const seat of seats) if (chosen.size < players) chosen.add(seat);
  return seats.filter((s) => chosen.has(s));
}

/** Plans a setup for a number of players. Problems say what stops it; the steps are those that could be planned. */
export function planSetup(setup: SetupFile, options: PlanOptions = {}): SetupPlan {
  const range = playerRange(setup);
  const players = options.players ?? range?.min;
  const problems = countProblems(setup, range, options.players);
  // A count the setup cannot take would only make every step it changes go wrong too.
  if (problems.length > 0) return { surfaces: [], steps: [], problems };
  problems.push(...seatProblems(setup));
  const seats = setup.seats ?? [];
  const inPlay = seatsInPlay(seats, players ?? 0, options.taken);
  const groups = { seat: inPlay, 'other-seats': seats.filter((s) => !inPlay.includes(s)) };
  const steps: SetupPlan['steps'] = [];
  for (const [index, step] of setup.steps.entries()) {
    const planner = new StepPlanner(index, players, problems);
    if (!planner.runs(step)) continue;
    const repeats = step.for ? planner.seatsFor(step.for, groups[step.for], seats) : [undefined];
    const planned = repeats.flatMap(
      (seat) => planner.plan(step, seat && { seat: seat.id, n: seats.indexOf(seat) + 1 }) ?? [],
    );
    steps.push(...roundTheTable(planned).map((one) => ({ step: one, index })));
  }
  const surfaces = [...inPlay.map(seatSurface), ...(setup.surfaces ?? [])];
  return { ...(players === undefined ? {} : { players }), surfaces, steps, problems };
}

/**
 * Deals into the hands of several seats go round the table one card at a time,
 * as one deal to all of them; every other step stays as it is.
 */
function roundTheTable(planned: PlannedStep[]): PlannedStep[] {
  const deals = planned.filter((p): p is Extract<PlannedStep, { deal: unknown }> => 'deal' in p);
  const toHands = deals.every(
    (p) => typeof p.deal.to === 'string' && p.deal.to.startsWith('hand:'),
  );
  if (planned.length < 2 || deals.length < planned.length || !toHands) return planned;
  return [{ deal: { ...deals[0]!.deal, round: deals.map((p) => p.deal.to as string) } }];
}

function seatSurface({ id, name, color }: SetupSeat): SetupSurface {
  return { id, ...(name ? { name } : {}), seat: true, ...(color ? { color } : {}) };
}

function countProblems(
  setup: SetupFile,
  range: PlayerRange | undefined,
  asked: number | undefined,
): Problem[] {
  if (range && range.min > range.max) {
    return [
      { path: ['players'], message: `"min" (${range.min}) is more than "max" (${range.max}).` },
    ];
  }
  const seats = setup.seats?.length;
  if (range && seats !== undefined && seats < range.max) {
    return [
      {
        path: ['players'],
        message: `${range.max} players need ${range.max} seats; there are ${seats}.`,
      },
    ];
  }
  if (asked === undefined) return [];
  // The count can come from a guest's message, and is saved with the table.
  if (!Number.isInteger(asked)) {
    return [{ path: [], message: `${JSON.stringify(asked)} is not a number of players.` }];
  }
  if (!range) return [{ path: [], message: 'This setup does not take a number of players.' }];
  if (asked < range.min || asked > range.max) {
    return [{ path: [], message: `This setup is for ${rangeText(range)} players, not ${asked}.` }];
  }
  return [];
}

/** A count range in words, such as `2 to 4`, or `3`. */
export function rangeText({ min, max }: PlayerRange): string {
  return min === max ? String(min) : `${min} to ${max}`;
}

function seatProblems(setup: SetupFile): Problem[] {
  const used = new Set((setup.surfaces ?? []).map((s) => s.id));
  const problems: Problem[] = [];
  for (const [i, seat] of (setup.seats ?? []).entries()) {
    if (used.has(seat.id)) {
      problems.push({
        path: ['seats', i, 'id'],
        message: `"${seat.id}" is already a seat or surface.`,
      });
    }
    used.add(seat.id);
  }
  return problems;
}

/** What `{seat}` and `{n}` stand for in one repeat of a step. */
interface SeatWords {
  seat: string;
  n: number;
}

/** Plans one step of the file, reporting what is wrong with it at its index. */
class StepPlanner {
  constructor(
    private readonly index: number,
    private readonly players: number | undefined,
    private readonly problems: Problem[],
  ) {}

  /** Whether the step runs with this count, as its `players` says. */
  runs(step: SetupStep): boolean {
    if (!step.players) return true;
    if (this.players === undefined) {
      this.problem(
        ['players'],
        'Only a setup with "players" or "seats" can run a step for some counts.',
      );
      return false;
    }
    return step.players.includes(this.players);
  }

  seatsFor(group: string, seats: SetupSeat[], all: readonly SetupSeat[]): SetupSeat[] {
    if (all.length === 0) this.problem(['for'], `"for: ${group}" needs the setup's "seats".`);
    return seats;
  }

  plan(step: SetupStep, words: SeatWords | undefined): PlannedStep | undefined {
    const rest = withoutRuns(step);
    if (!words && /\{(seat|n)\}/.test(JSON.stringify(rest))) {
      this.problem([], '"{seat}" and "{n}" only work in a step with "for".');
      return undefined;
    }
    const filled = words ? fillIn(rest, words) : rest;
    if ('place' in filled) {
      const at = this.pick(filled.at, ['at']);
      return at === undefined ? undefined : { ...filled, at };
    }
    if ('deal' in filled) {
      const picked = this.pick(filled.deal.to, ['deal', 'to']);
      const to = picked === 'hand' ? this.seatHandOf(step.for, words) : picked;
      const count = this.pick(filled.deal.count, ['deal', 'count']);
      if (to === undefined || count === undefined) return undefined;
      return { ...filled, deal: { ...filled.deal, to, count } };
    }
    return filled;
  }

  /** `hand:` and the hand of the seat a step is repeated for, as a deal's `to: hand` means. */
  private seatHandOf(repeat: SetupStep['for'], words: SeatWords | undefined): string | undefined {
    if (repeat === 'seat' && words) return `hand:${seatHand(words.seat)}`;
    this.problem(
      ['deal', 'to'],
      '"to: hand" deals into the hands of the seats in play, in a step with "for: seat".',
    );
    return undefined;
  }

  /** The value for the player count, from a value or a value for each count. */
  private pick<T>(value: T | Record<string, T>, path: string[]): T | undefined {
    if (!isPerCount(value)) return value;
    if (this.players === undefined) {
      this.problem(path, 'A value for each player count needs "players" or "seats" in the setup.');
      return undefined;
    }
    const picked = value[String(this.players)];
    if (picked === undefined) this.problem(path, `There is no value for ${this.players} players.`);
    return picked;
  }

  private problem(path: (string | number)[], message: string): void {
    const at = ['steps', this.index, ...path];
    const key = JSON.stringify([at, message]);
    if (!this.problems.some((p) => JSON.stringify([p.path, p.message]) === key)) {
      this.problems.push({ path: at, message });
    }
  }
}

function isPerCount<T>(value: T | Record<string, T>): value is Record<string, T> {
  return value instanceof Object && !Array.isArray(value);
}

/** Each kind of step without what says when it runs. */
type Plain<S> = S extends unknown ? Omit<S, Runs> : never;

function withoutRuns(step: SetupStep): Plain<SetupStep> {
  const plain: Partial<SetupStep> = { ...step };
  delete plain.for;
  delete plain.players;
  return plain as Plain<SetupStep>;
}

/** Puts the seat's id and number in for `{seat}` and `{n}`, in every text of a step. */
function fillIn<T>(value: T, words: SeatWords): T {
  if (typeof value === 'string') {
    return value.replaceAll('{seat}', words.seat).replaceAll('{n}', String(words.n)) as T;
  }
  if (Array.isArray(value)) return value.map((v: unknown) => fillIn(v, words)) as T;
  if (value instanceof Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillIn(v, words)])) as T;
  }
  return value;
}
