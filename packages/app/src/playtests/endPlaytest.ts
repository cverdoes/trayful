// Ending a playtest: what it recorded so far, then save it, throw it away, or go on recording.
import type { PlaytestStatus } from '@trayful/core';
import { choose } from '../ui/dialogs';
import { fetchPlaytest, type PlaytestSummary } from './api';
import { duration, roundsText } from './format';

/** What the host decided on ending: keep the log, delete it, or go back to recording. */
export type EndChoice = 'save' | 'discard' | 'resume';

/**
 * Sums up the playtest running at a table and asks what to do with it: Save ends it and
 * keeps the log, Discard ends it and deletes the log, Keep recording backs out.
 */
export async function askToEnd(project: string, playtest: PlaytestStatus): Promise<EndChoice> {
  const summary = await fetchPlaytest(project, playtest.id).catch(() => undefined);
  const choice = await choose({
    title: 'End this playtest?',
    facts: summaryLines(playtest, summary, new Date().toISOString()),
    text: 'Save keeps the log in Playtests and asks the players the questions at the end. Discard deletes it and asks nobody. Either way, turns stop and the table stays as it is.',
    options: [
      { value: 'resume', label: 'Keep recording' },
      { value: 'discard', label: 'Discard', variant: 'danger' },
      { value: 'save', label: 'Save', variant: 'primary' },
    ],
  });
  return choice === 'save' || choice === 'discard' ? choice : 'resume';
}

/**
 * The playtest so far, a line each: how long it ran, then, when the log could be read,
 * who played and the moves, the notes, and the rounds and turns if anyone kept turns.
 */
export function summaryLines(
  playtest: PlaytestStatus,
  summary: PlaytestSummary | undefined,
  now: string,
): string[] {
  const lines = [`Ran for ${duration({ started: playtest.started, ended: now }).toLowerCase()}`];
  if (summary) {
    if (summary.players.length) lines.push(`Played by ${summary.players.join(', ')}`);
    lines.push(summary.changes === 1 ? '1 move' : `${summary.changes} moves`);
  }
  lines.push(playtest.notes === 1 ? '1 note' : `${playtest.notes} notes`);
  if (summary?.turns) {
    const turns = summary.turns.players.reduce((sum, player) => sum + player.turns, 0);
    lines.push(`${roundsText(summary.turns)}, ${turns === 1 ? '1 turn' : `${turns} turns`}`);
  }
  return lines;
}
