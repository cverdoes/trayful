import { describe, expect, it } from 'vitest';
import { listedUnder, problemLines, refusalSummary } from '../../src/design/refusal';

describe('a refused save', () => {
  it('lists each problem once, with the files and lines it is on', () => {
    const missing = 'Missing value for field "season".';
    expect(
      problemLines([
        { file: 'inventory.yaml', line: 7, message: missing },
        { file: 'inventory.yaml', line: 13, message: missing },
        { file: 'data/actions.csv', line: 2, message: missing },
        { file: 'data/actions.csv', line: 3, message: missing },
        { file: 'data/actions.csv', line: 4, message: missing },
        { file: 'setups/default.yaml', message: 'There is no component "coin".' },
        { file: 'inventory.yaml', line: 20, message: '"cost" must be a number.' },
      ]),
    ).toEqual([
      'Missing value for field "season" in inventory.yaml (lines 7 and 13) and data/actions.csv (lines 2, 3 and 4).',
      'There is no component "coin" in setups/default.yaml.',
      '"cost" must be a number in inventory.yaml (line 20).',
    ]);
  });

  it('sums up a long list in its last line', () => {
    const problems = Array.from({ length: 12 }, (_, n) => ({
      file: 'inventory.yaml',
      line: n + 1,
      message: `Problem ${n + 1}.`,
    }));
    const lines = problemLines(problems);
    expect(lines).toHaveLength(8);
    expect(lines.at(-1)).toBe('And 5 more problems.');
  });

  it('keeps the server’s own words, not its list', () => {
    expect(
      refusalSummary(
        'That change would break the project, so it was not made:\n  inventory.yaml:7:9  error  Missing value',
      ),
    ).toBe('That change would break the project, so it was not made.');
  });

  it('lists what a refusal without problems put under its words', () => {
    expect(listedUnder('Invalid component:\n  size: must be a number\n  is: unknown kind')).toEqual(
      ['size: must be a number', 'is: unknown kind'],
    );
  });
});
