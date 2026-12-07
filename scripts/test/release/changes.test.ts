/**
 * Folding the entries in changes/ into CHANGELOG.md.
 */
import { describe, expect, it } from 'vitest';
import { foldChanges } from '../../release/changes.js';

const changelog = '# Changelog\n\nIntro.\n\n## Unreleased\n\n- Old line.\n\n## 0.5.0\n\n- Done.\n';

describe('foldChanges', () => {
  it('puts the entries at the top of Unreleased, in order', () => {
    expect(foldChanges(changelog, ['- First.\n', '- Second.\n- Its second line.\n'])).toBe(
      '# Changelog\n\nIntro.\n\n## Unreleased\n\n- First.\n- Second.\n- Its second line.\n- Old line.\n\n## 0.5.0\n\n- Done.\n',
    );
  });

  it('starts Unreleased above the last version when a release used it up', () => {
    const released = '# Changelog\n\nIntro.\n\n## 0.5.0\n\n- Done.\n';
    expect(foldChanges(released, ['- New.'])).toBe(
      '# Changelog\n\nIntro.\n\n## Unreleased\n\n- New.\n\n## 0.5.0\n\n- Done.\n',
    );
  });

  it('changes nothing without entries', () => {
    expect(foldChanges(changelog, [' \n'])).toBe(changelog);
  });
});
