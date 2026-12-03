import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { componentFields } from '../../src/components/component.js';
import { formatDiagnostic } from '../../src/diagnostics.js';
import { loadProject } from '../../src/loading/load.js';
import { kitColorProblems, kitColors } from '../../src/project/kits.js';

const LIBRARY = [
  'kind: library',
  'components:',
  "  - { id: worker, size: 16, is: piece, face: { shape: meeple, fill: '{{player}}' } }",
  '  - id: role',
  '    size: [40, 60]',
  '    is: piece',
  '    fields: { name: string }',
  "    face: { labels: [{ field: name, at: [2, 2] }], stroke: '{{ player }}' }",
  '  - { id: coin, size: 10, is: piece, fields: { player: string } }',
].join('\n');

/** Loads a project with these player colours and inventory entries. */
async function load(colors: string | undefined, entries: string[]) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'trayful-kits-'));
  const files: Record<string, string> = {
    'trayful.yaml': [
      'name: Kits',
      'format: trayful/2',
      'libraries: [lib.yaml]',
      'inventory: inventory.yaml',
      ...(colors === undefined ? [] : [`playerColors: ${colors}`]),
    ].join('\n'),
    'assets.yaml': 'kind: assets\ncolors: { forest: "#134034", lake-blue: "#3d6f8c" }\n',
    'lib.yaml': LIBRARY,
    'inventory.yaml': [
      'kind: inventory',
      `components:${entries.length ? '' : ' []'}`,
      ...entries,
    ].join('\n'),
  };
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(dir, file), text);
  return loadProject(dir);
}

const messages = async (colors: string | undefined, entries: string[]) =>
  (await load(colors, entries)).diagnostics.map((d) => formatDiagnostic(d));

describe('player kits', () => {
  it('make one set per player colour, with count copies each and the colour as player', async () => {
    const result = await load('[red, { color: forest, name: Forest farm }]', [
      '  - { component: worker, kit: true, count: 2 }',
      '  - { component: role, kit: true, items: [{ name: Farmer }] }',
    ]);
    expect(result.diagnostics).toEqual([]);
    expect(result.project!.components.map((c) => [c.id, c.data.player])).toEqual([
      ['worker.red.1', 'red'],
      ['worker.red.2', 'red'],
      ['worker.forest.1', 'forest'],
      ['worker.forest.2', 'forest'],
      ['role.farmer.red', 'red'],
      ['role.farmer.forest', 'forest'],
    ]);
  });

  it('give a component one copy per colour without a copy number', async () => {
    const result = await load('[red, forest]', ['  - { component: worker, kit: true }']);
    expect(result.project!.components.map((c) => c.id)).toEqual(['worker.red', 'worker.forest']);
  });

  it('leave projects without kits as they were', async () => {
    const result = await load(undefined, [
      '  - { component: worker, count: 2 }',
      '  - { component: coin, data: { player: anyone } }',
    ]);
    expect(result.project!.components.map((c) => [c.id, c.data])).toEqual([
      ['worker.1', {}],
      ['worker.2', {}],
      ['coin', { player: 'anyone' }],
    ]);
  });

  it('report a kit with no colours, with each, or on a component with a player field', async () => {
    expect(await messages(undefined, ['  - { component: worker, kit: true }'])).toEqual([
      'inventory.yaml:3:26  error  There are no player colours to make kits in. List them as "playerColors" in trayful.yaml. (at components[0].kit)',
    ]);
    expect(
      await messages('[red]', [
        '  - { component: role, kit: true, each: { name: [A, B] } }',
        '  - { component: coin, kit: true }',
      ]),
    ).toEqual([
      'inventory.yaml:3:24  error  A player kit entry cannot use "each". (at components[0].kit)',
      'inventory.yaml:4:24  error  "coin" has a field "player" of its own; a player kit gives it the player\'s colour. Rename the field. (at components[1].kit)',
    ]);
  });

  it('warn when a component drawn in its player colour is put in the box outside a kit', async () => {
    expect(await messages('[red]', ['  - { component: worker }'])).toEqual([
      'inventory.yaml:3:5  warning  "worker" is drawn in its player\'s colour ({{player}}), but this entry is not part of the player kit, so its components have none. Add "kit: true". (at components[0])',
    ]);
  });

  it('report player colours given twice or that are no colour', async () => {
    expect(await messages('[red, lake-blue, red, farm-2]', [])).toEqual([
      'trayful.yaml:5:32  error  "red" is a player colour twice. (at playerColors[2])',
      'trayful.yaml:5:37  error  "farm-2" is not one of the assets file\'s colours. Add it under "colors" there. (at playerColors[3])',
    ]);
  });
});

describe('kitColors', () => {
  it('names each colour by its own name, else the colour', () => {
    expect(kitColors({ playerColors: ['red', { color: 'forest', name: 'Forest' }] })).toEqual([
      { color: 'red', name: 'red' },
      { color: 'forest', name: 'Forest' },
    ]);
    expect(kitColors({})).toEqual([]);
    expect(kitColorProblems([], {})).toEqual([]);
  });

  it('makes player an optional field of components that use it', () => {
    expect(
      componentFields({ id: 'w', size: 1, is: 'piece', face: { fill: '{{player}}' } }).player,
    ).toEqual({ type: 'string', optional: true });
  });
});
