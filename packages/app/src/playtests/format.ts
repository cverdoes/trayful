// Playtests in words: when they ran, for how long, on which version, and as Markdown to
// paste into notes or a design journal.
import type { PlaytestReading, PlaytestSummary, QuestionAnswers, TurnSummary } from './api';

/** A day and time, as this browser writes them. */
export function when(at: string): string {
  return new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** A time of day to the second, for the moments of a playtest. */
export function moment(at: string): string {
  return new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** How long a playtest ran, or that it still runs. */
export function duration(playtest: Pick<PlaytestSummary, 'started' | 'ended'>): string {
  if (!playtest.ended) return 'Recording';
  const minutes = Math.round((Date.parse(playtest.ended) - Date.parse(playtest.started)) / 60_000);
  if (minutes < 1) return 'Under a minute';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Which version of the components was played: the label, the commit and the fingerprint. */
export function versionOf(
  playtest: Pick<PlaytestSummary, 'version' | 'commit' | 'fingerprint'>,
): string {
  return [playtest.version, playtest.commit, playtest.fingerprint].filter(Boolean).join(' · ');
}

/** A playtest as Markdown: what it was, then what happened, a line each. */
export function toMarkdown(playtest: PlaytestReading): string {
  const facts = [
    `- Table: ${playtest.table}`,
    `- Started: ${when(playtest.started)}`,
    `- Length: ${duration(playtest)}`,
    `- Players: ${playtest.players.join(', ') || 'nobody'}`,
    `- Version: ${versionOf(playtest)}`,
    `- Changes: ${playtest.changes}`,
    `- Notes: ${playtest.notes}`,
    ...(playtest.turns ? [`- Turns: ${roundsText(playtest.turns)}`] : []),
    ...(playtest.turns ? turnLines(playtest.turns).map((line) => `  - ${line}`) : []),
  ];
  const timeline = playtest.timeline.map((entry) => `- ${moment(entry.at)} ${entry.text}`);
  const answers = playtest.questions.flatMap((question) => [
    `### ${question.text}`,
    '',
    ...answerLines(question),
    '',
  ]);
  return [
    `# Playtest ${playtest.id}`,
    '',
    ...facts,
    '',
    ...(answers.length ? ['## Answers', '', ...answers] : []),
    '## What happened',
    '',
    ...timeline,
    '',
  ].join('\n');
}

/** How many rounds a playtest reached. */
export function roundsText(turns: TurnSummary): string {
  return turns.rounds === 1 ? '1 round' : `${turns.rounds} rounds`;
}

/**
 * Each player's turns in words: how many, how long they took, and the longest they
 * waited for their next one.
 */
export function turnLines(turns: TurnSummary): string[] {
  return turns.players.map(({ name, turns: count, averageSeconds, longestWaitSeconds }) => {
    const taken = `${name}: ${count === 1 ? '1 turn' : `${count} turns`}, ${span(averageSeconds)} on average`;
    return longestWaitSeconds === undefined
      ? taken
      : `${taken}, waited up to ${span(longestWaitSeconds)}`;
  });
}

/** A stretch of time in minutes and seconds, such as "1 min 20 s". */
function span(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** A question's answers, a line each, with the average first for a rating. */
export function answerLines(question: QuestionAnswers): string[] {
  if (!question.answers.length) return ['No answers yet.'];
  const average = question.average === undefined ? [] : [`Average: ${question.average} of 5`];
  return [
    ...average,
    ...question.answers.map(({ name, value }) => `- ${name ? `${name}: ` : ''}${value}`),
  ];
}
