// Playtests in words: when they ran, for how long, on which version, and as Markdown to
// paste into notes or a design journal.
import type { PlaytestReading, PlaytestSummary, QuestionAnswers } from './api';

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

/** A question's answers, a line each, with the average first for a rating. */
export function answerLines(question: QuestionAnswers): string[] {
  if (!question.answers.length) return ['No answers yet.'];
  const average = question.average === undefined ? [] : [`Average: ${question.average} of 5`];
  return [
    ...average,
    ...question.answers.map(({ name, value }) => `- ${name ? `${name}: ` : ''}${value}`),
  ];
}
