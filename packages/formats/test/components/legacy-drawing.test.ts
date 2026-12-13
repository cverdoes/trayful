// The upgrade must not change how anything looks. These tests draw each old type the
// way the first format's renderer did, and compare that with drawingOf on the upgraded
// component.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { loadProject } from '../../src/loading/load.js';
import { LegacyLibraryFile, type LegacyComponentType } from '../../src/schemas/index.js';
import { legacyHarvestMoon } from '../paths.js';
import { expectSameLook } from './legacy-look.js';

const fixture = legacyHarvestMoon;

async function readLegacyLibrary(file: string) {
  return LegacyLibraryFile.parse(parse(await readFile(`${fixture}/${file}`, 'utf8')));
}

describe('upgraded components look as they did', () => {
  it('for every type of the old Harvest Moon, with each component’s data', async () => {
    const libraries = [
      await readLegacyLibrary('library/cards.yaml'),
      await readLegacyLibrary('library/pieces.yaml'),
    ];
    const types = libraries.flatMap((l) => l.types);
    const palette = Object.assign({}, ...libraries.map((l) => l.palette));
    const { components } = (await loadProject(fixture)).project!;
    expect(types).toHaveLength(6);
    expectSameLook(types, palette, (id) => [
      {},
      ...components.filter((c) => c.type === id).map((c) => c.data),
    ]);
  });

  it('for each old base, shape and kind of face', () => {
    const at: [number, number] = [2, 3];
    const types: LegacyComponentType[] = [
      { id: 'zone', base: 'zone', size: 50, snap: [{ id: 'a', area: { at, size: 5 } }] },
      { id: 'filled-zone', base: 'zone', size: 50, fill: 'paper' },
      { id: 'pawn', base: 'meeple', size: 16, fill: '{{colour}}' },
      { id: 'cube', base: 'meeple', size: 8, shape: 'cube', corner: 1 },
      { id: 'die', base: 'die', size: 16, faces: ['a', 'b'], front: { stroke: 'ink' } },
      { id: 'counter', base: 'counter', size: 20, range: [1, 9], corner: 4 },
      {
        id: 'tile',
        base: 'tile',
        size: 40,
        shape: 'hex',
        fill: 'paper',
        front: {
          layers: [
            { text: '{{name}}', at, color: 'ink' },
            { text: 'Fixed', align: 'right' },
          ],
        },
        back: { layers: [{ image: 'art/back.svg' }, { text: 'Back', valign: 'bottom' }] },
      },
      {
        id: 'token',
        base: 'token',
        size: 20,
        shape: 'circle',
        front: {
          fill: 'ink',
          layers: [
            { image: '{{art}}', when: '{{art}}' },
            { shape: 'hex', r: 3, stroke: 'paper' },
            { image: 'art/icon.svg', at, size: 4, fit: 'contain', opacity: 0.5, rotate: 30 },
          ],
        },
        back: { stroke: '{{colour}}' },
      },
      { id: 'card', base: 'card', size: [63, 88], fill: '{{colour}}' },
      { id: 'board', base: 'board', size: 300, front: { layers: [{ image: 'art/board.png' }] } },
    ];
    const palette = { ink: '#222', paper: '#fffbe8', red: '#c00' };
    expectSameLook(types, palette, () => [
      {},
      { colour: 'red', name: 'Ann', art: 'art/a.png' },
      { colour: '#00f', name: '', art: '' },
    ]);
  });
});
