// Turns in a playtest log: how many each player took, how long they took, and how long
// they waited between them, the downtime designers watch for.
import type { PlaytestLine, PlaytestStart, TableTurn } from '@trayful/formats';

/** One player's turns in a playtest. */
export interface PlayerTurns {
  name: string;
  turns: number;
  /** How long a turn of theirs took on average, in whole seconds. */
  averageSeconds: number;
  /** The longest wait between the end of one of their turns and the start of the next, in whole seconds. */
  longestWaitSeconds?: number;
}

/** The turns of a playtest at a glance, when anyone kept turns. */
export interface TurnSummary {
  /** The highest round reached. */
  rounds: number;
  players: PlayerTurns[];
}

/** One stretch of the playtest while it was one player's turn, or everyone's. */
interface Stretch {
  player?: string;
  name?: string;
  round: number;
  from: number;
  to: number;
}

/** How a playtest's turns went, or nothing when nobody kept turns while it ran. */
export function turnSummary(lines: readonly PlaytestLine[]): TurnSummary | undefined {
  const stretches = stretchesOf(lines);
  if (stretches.length === 0) return undefined;
  const players = [...new Set(stretches.flatMap((s) => (s.player ? [s.player] : [])))];
  return {
    rounds: Math.max(...stretches.map((s) => s.round)),
    players: players.map((id) => playerTurns(stretches.filter((s) => s.player === id))),
  };
}

function playerTurns(own: readonly Stretch[]): PlayerTurns {
  const total = own.reduce((sum, s) => sum + (s.to - s.from), 0);
  const waits = own.slice(1).map((s, i) => s.from - own[i]!.to);
  return {
    name: own.findLast((s) => s.name)?.name ?? own[0]!.player!,
    turns: own.length,
    averageSeconds: seconds(total / own.length),
    ...(waits.length ? { longestWaitSeconds: seconds(Math.max(...waits)) } : {}),
  };
}

/**
 * The stretches of turns from the start of the log to its end (or its last line while
 * it runs), one per turn: the same turn given again goes on the same stretch.
 */
function stretchesOf(lines: readonly PlaytestLine[]): Stretch[] {
  const start = lines.find((line): line is PlaytestStart => line.kind === 'start');
  if (!start) return [];
  const stretches: Stretch[] = [];
  let current: Stretch | undefined;
  const close = (at: string) => {
    if (current) current.to = Math.max(current.from, Date.parse(at));
    current = undefined;
  };
  const begin = (at: string, turn: Pick<TableTurn, 'round' | 'player'>, name?: string) => {
    if (current && current.player === turn.player && current.round === turn.round) return;
    close(at);
    current = { ...turn, ...(name ? { name } : {}), from: Date.parse(at), to: Date.parse(at) };
    stretches.push(current);
  };
  if (start.state.turn) begin(start.at, start.state.turn, nameIn(start, start.state.turn.player));
  for (const line of lines) {
    if (line.kind !== 'turn') continue;
    if (line.round === undefined) close(line.at);
    else begin(line.at, { round: line.round, player: line.player }, line.name);
  }
  close((lines.findLast((line) => line.kind === 'end') ?? lines.at(-1)!).at);
  return stretches;
}

function nameIn(start: PlaytestStart, player: string | undefined): string | undefined {
  return player === undefined ? undefined : start.players.find((p) => p.id === player)?.name;
}

function seconds(ms: number): number {
  return Math.round(ms / 1000);
}
