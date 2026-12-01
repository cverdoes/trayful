// How many players a table is set up for, and how many sit at it: for setting it
// up again for the players who sat down.
import { surfacesOf, type ProjectView, type SetupSummary, type TableView } from '@trayful/core';
import type { FormOption } from '../ui/dialogs';

/** The table's setup when it takes a number of players, and the count it was set up for. */
export function countedSetup(
  view: ProjectView,
  table: TableView,
): { setup: SetupSummary & Required<Pick<SetupSummary, 'players'>>; players: number } | undefined {
  const made = table.setup;
  if (!made || made.players === undefined) return undefined;
  const setup = view.setups.find((s) => s.id === made.name);
  if (!setup?.players) return undefined;
  return { setup: { ...setup, players: setup.players }, players: made.players };
}

/** How many seats have someone sitting at them. */
export function seatedCount(table: TableView): number {
  return surfacesOf(table).filter((s) => s.seat && s.player !== undefined).length;
}

/**
 * The count to set the table up again for, so it fits the players who sat down:
 * when that differs from the count it was set up for, and its setup takes it.
 */
export function countForSeated(view: ProjectView, table: TableView): number | undefined {
  const counted = countedSetup(view, table);
  if (!counted) return undefined;
  const seated = seatedCount(table);
  const { min, max } = counted.setup.players;
  return seated !== counted.players && seated >= min && seated <= max ? seated : undefined;
}

/** The counts a setup is for, as the choices of a drop-down; none for a setup that takes no count. */
export function countChoices(players: { min: number; max: number } | undefined): FormOption[] {
  if (!players) return [];
  const counts = Array.from({ length: players.max - players.min + 1 }, (_, i) => players.min + i);
  return counts.map((n) => ({ value: String(n), label: playersText(n) }));
}

/** A number of players in words, such as `1 player` or `3 players`. */
export function playersText(n: number): string {
  return n === 1 ? '1 player' : `${n} players`;
}
