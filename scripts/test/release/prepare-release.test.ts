/**
 * Choosing a release version and naming its changelog section.
 */
import { describe, expect, it } from 'vitest';
import { nameSection, nextVersion, sectionOf } from '../../release/prepare-release.js';

describe('nextVersion', () => {
  it('raises the prerelease number', () => {
    expect(nextVersion('0.6.0-next.2', 'next')).toBe('0.6.0-next.3');
  });
  it('starts a prerelease of the next minor from a release', () => {
    expect(nextVersion('0.5.0', 'next')).toBe('0.6.0-next.1');
  });
  it('drops the suffix for the release', () => {
    expect(nextVersion('0.6.0-next.3', 'release')).toBe('0.6.0');
  });
  it('bumps a release', () => {
    expect(nextVersion('0.5.0', 'patch')).toBe('0.5.1');
    expect(nextVersion('0.5.1', 'minor')).toBe('0.6.0');
    expect(nextVersion('0.5.1', 'major')).toBe('1.0.0');
  });
  it('takes a version as it is', () => {
    expect(nextVersion('0.5.0', '0.7.0-rc.1')).toBe('0.7.0-rc.1');
  });
  it('refuses steps that do not fit', () => {
    expect(() => nextVersion('0.5.0', 'release')).toThrow('already a release');
    expect(() => nextVersion('0.6.0-next.1', 'minor')).toThrow('prerelease');
    expect(() => nextVersion('0.5.0', 'huge')).toThrow('Unknown step');
  });
});

describe('changelog sections', () => {
  const changelog = '# Changelog\n\n## Unreleased\n\n- New.\n\n## 0.5.0\n\n- Old.\n';
  it('renames Unreleased and reads the section back', () => {
    const named = nameSection(changelog, '0.6.0-next.1');
    expect(named).toContain('## 0.6.0-next.1\n\n- New.');
    expect(sectionOf(named, '0.6.0-next.1')).toBe('- New.');
    expect(sectionOf(named, '9.9.9')).toBe('');
  });
  it('refuses a changelog without Unreleased', () => {
    expect(() => nameSection('# Changelog\n', '1.0.0')).toThrow('no ## Unreleased');
  });
});
