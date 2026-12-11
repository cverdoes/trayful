import { describe, expect, it } from 'vitest';
import { sheetCsvUrl } from '../../src/loading/sheets.js';

const csv = (link: string) => sheetCsvUrl(link)?.href;

describe('sheet links', () => {
  it('reads the tab a sharing link points at as CSV', () => {
    expect(csv('https://docs.google.com/spreadsheets/d/1aB-c_9/edit?usp=sharing#gid=42')).toBe(
      'https://docs.google.com/spreadsheets/d/1aB-c_9/export?format=csv&gid=42',
    );
    expect(csv('https://docs.google.com/spreadsheets/d/1aB/edit?gid=7#gid=7')).toBe(
      'https://docs.google.com/spreadsheets/d/1aB/export?format=csv&gid=7',
    );
  });

  it('reads the first tab when the link names none', () => {
    expect(csv('https://docs.google.com/spreadsheets/d/1aB')).toBe(
      'https://docs.google.com/spreadsheets/d/1aB/export?format=csv',
    );
  });

  it('reads a sheet published to the web through its published copy', () => {
    expect(csv('https://docs.google.com/spreadsheets/d/e/2PACX-1v/pubhtml?gid=3')).toBe(
      'https://docs.google.com/spreadsheets/d/e/2PACX-1v/pub?output=csv&gid=3',
    );
  });

  it('refuses anything that is not a Google Sheets document', () => {
    for (const link of [
      'not a link',
      'file://docs.google.com/spreadsheets/d/1aB',
      'https://docs.google.com.evil.test/spreadsheets/d/1aB',
      'https://docs.google.com/document/d/1aB',
      'https://user@docs.google.com/spreadsheets/d/1aB',
    ]) {
      expect(csv(link), link).toBeUndefined();
    }
  });

  it('leaves out a tab that is not a number', () => {
    expect(csv('https://docs.google.com/spreadsheets/d/1aB/edit#gid=x&y')).toBe(
      'https://docs.google.com/spreadsheets/d/1aB/export?format=csv',
    );
  });
});
