import { describe, expect, it } from 'vitest';
import type { PlaytestReading } from '../../src/playtests/api';
import { duration, toMarkdown, versionOf } from '../../src/playtests/format';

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
  timeline: [
    { at: '2026-11-30T14:01:00.000Z', kind: 'change', text: 'Anna moved Coins' },
    { at: '2026-11-30T15:12:00.000Z', kind: 'end', text: 'The playtest ended' },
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
});
