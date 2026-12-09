import { describe, expect, it } from 'vitest';
import type { PlaytestReading } from '../../src/playtests/api';
import {
  answerLines,
  duration,
  roundsText,
  toMarkdown,
  turnLines,
  versionOf,
} from '../../src/playtests/format';

const playtest: PlaytestReading = {
  id: '2026-11-30-table-1-1',
  table: 'table-1',
  recording: false,
  started: '2026-11-30T14:00:00.000Z',
  ended: '2026-11-30T15:12:00.000Z',
  version: '0.3',
  fingerprint: 'a1b2c3d4e5f6',
  commit: '1234567+',
  players: ['Anna', 'Claude'],
  changes: 1,
  notes: 0,
  projectChanges: 0,
  answers: 0,
  questions: [],
  timeline: [
    { at: '2026-11-30T14:01:00.000Z', kind: 'change', text: 'Anna moved Coins', step: 1 },
    { at: '2026-11-30T15:12:00.000Z', kind: 'end', text: 'The playtest ended', step: 1 },
  ],
};

describe('playtests in words', () => {
  it('say how long one ran, or that it still runs', () => {
    expect(duration(playtest)).toBe('1 h 12 min');
    expect(duration({ started: playtest.started, ended: '2026-11-30T14:25:00.000Z' })).toBe(
      '25 min',
    );
    expect(duration({ started: playtest.started, ended: playtest.started })).toBe('Under a minute');
    expect(duration({ started: playtest.started })).toBe('Recording');
  });

  it('name the version played by its label, commit and fingerprint', () => {
    expect(versionOf(playtest)).toBe('0.3 · 1234567+ · a1b2c3d4e5f6');
    expect(versionOf({ fingerprint: 'a1b2c3d4e5f6' })).toBe('a1b2c3d4e5f6');
  });

  it('copy out as Markdown: what it was, then a line for each moment', () => {
    const markdown = toMarkdown(playtest);
    expect(markdown).toMatch(/^# Playtest 2026-11-30-table-1-1\n/);
    expect(markdown).toContain('- Players: Anna, Claude');
    expect(markdown).toContain('- Version: 0.3 · 1234567+ · a1b2c3d4e5f6');
    expect(markdown).toContain('## What happened');
    expect(markdown).toMatch(/\n- .+ Anna moved Coins\n/);
  });

  it('copy out the answers to the questions at the end, before what happened', () => {
    const markdown = toMarkdown({
      ...playtest,
      answers: 3,
      rating: 4.5,
      questions: [
        {
          text: 'How much did you enjoy it?',
          answer: 'rating',
          answers: [
            { name: 'Anna', value: 4 },
            { name: 'Bo', value: 5 },
          ],
          average: 4.5,
        },
        { text: 'Was anything confusing?', answer: 'text', answers: [{ value: 'The coins' }] },
        { text: 'What would you change first?', answer: 'text', answers: [] },
      ],
    });
    expect(markdown).toContain(
      '## Answers\n\n### How much did you enjoy it?\n\nAverage: 4.5 of 5\n- Anna: 4\n- Bo: 5\n',
    );
    expect(markdown).toContain('### Was anything confusing?\n\n- The coins\n');
    expect(markdown).toContain('### What would you change first?\n\nNo answers yet.\n');
    expect(markdown.indexOf('## Answers')).toBeLessThan(markdown.indexOf('## What happened'));
  });

  it('leave the answers out when no questions were asked', () => {
    expect(toMarkdown(playtest)).not.toContain('## Answers');
    expect(answerLines({ text: 'Q', answer: 'text', answers: [] })).toEqual(['No answers yet.']);
  });

  it('say how turns went: rounds, then each player’s turns and longest wait', () => {
    const turns = {
      rounds: 3,
      players: [
        { name: 'Anna', turns: 3, averageSeconds: 80, longestWaitSeconds: 120 },
        { name: 'Bo', turns: 1, averageSeconds: 45 },
      ],
    };
    expect(roundsText(turns)).toBe('3 rounds');
    expect(roundsText({ rounds: 1, players: [] })).toBe('1 round');
    expect(turnLines(turns)).toEqual([
      'Anna: 3 turns, 1 min 20 s on average, waited up to 2 min',
      'Bo: 1 turn, 45 s on average',
    ]);
    expect(toMarkdown({ ...playtest, turns })).toContain(
      '- Turns: 3 rounds\n  - Anna: 3 turns, 1 min 20 s on average, waited up to 2 min\n',
    );
    expect(toMarkdown(playtest)).not.toContain('Turns');
  });
});
