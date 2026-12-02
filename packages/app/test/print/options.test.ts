import { describe, expect, it } from 'vitest';
import {
  defaultOptions,
  guidesFor,
  loadOptions,
  readOptions,
  writeOptions,
} from '../../src/print/options';

const defaults = defaultOptions(['sv-SE']);

describe('print options in the address', () => {
  it('starts from A4, a 6 mm margin, every copy and both sides', () => {
    expect(defaults).toMatchObject({
      paper: 'a4',
      margin: 6,
      orientation: 'auto',
      copies: 'every',
      sides: 'both',
      flip: 'long',
    });
    expect(defaultOptions(['en-US']).paper).toBe('letter');
  });

  it('reads what an address asks for', () => {
    const params = new URLSearchParams(
      'print&paper=letter&margin=4.5&orientation=landscape&copies=designs&sides=fronts&flip=short&only=coin,card.score',
    );
    expect(readOptions(params, defaults)).toEqual({
      ...defaults,
      paper: 'letter',
      custom: [215.9, 279.4],
      margin: 4.5,
      orientation: 'landscape',
      copies: 'designs',
      sides: 'fronts',
      flip: 'short',
      only: ['coin', 'card.score'],
    });
  });

  it('reads a custom paper size written as width x height', () => {
    const options = readOptions(new URLSearchParams('paper=200x280'), defaults);
    expect(options).toMatchObject({ paper: 'custom', custom: [200, 280] });
  });

  it('ignores values it does not understand, so an old link still opens', () => {
    const params = new URLSearchParams('paper=b5&margin=-3&sides=middle&paper=1x1');
    expect(readOptions(params, defaults)).toEqual(defaults);
    expect(readOptions(new URLSearchParams('margin=abc'), defaults).margin).toBe(6);
  });

  it('writes only what differs from the defaults, and reads back what it wrote', () => {
    const options = {
      ...defaults,
      paper: 'custom' as const,
      custom: [200, 280] as [number, number],
      copies: 'designs' as const,
      only: ['coin'],
    };
    const params = new URLSearchParams('project=harvest-moon&print&margin=9');
    writeOptions(params, options, defaults);
    expect(params.toString()).toBe(
      'project=harvest-moon&print=&paper=200x280&copies=designs&only=coin',
    );
    expect(readOptions(params, defaults)).toEqual(options);
  });
});

describe('bleed and cut guides', () => {
  it('reads bleed in millimetres and the cut guides from the address', () => {
    const options = readOptions(new URLSearchParams('bleed=3.175&guides=none'), defaults);
    expect(options).toMatchObject({ bleed: 3.175, guides: 'none' });
    expect(readOptions(new URLSearchParams('bleed=20'), defaults).bleed).toBe(0);
  });

  it('reads the resolution of exported pictures, from the ones offered', () => {
    expect(readOptions(new URLSearchParams('dpi=600'), defaults).dpi).toBe(600);
    expect(readOptions(new URLSearchParams('dpi=72'), defaults).dpi).toBe(300);
  });

  it('draws crop marks instead of an outline when there is bleed', () => {
    expect(guidesFor({ bleed: 0, guides: 'outline' })).toBe('outline');
    expect(guidesFor({ bleed: 3, guides: 'outline' })).toBe('marks');
    expect(guidesFor({ bleed: 3, guides: 'none' })).toBe('none');
  });
});

describe('loadOptions', () => {
  it('uses the address over the defaults when nothing is remembered', () => {
    expect(loadOptions('harvest-moon', '?paper=a3', defaults).paper).toBe('a3');
  });
});
