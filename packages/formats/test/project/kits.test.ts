import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { componentFields } from '../../src/components/component.js';
import { formatDiagnostic } from '../../src/diagnostics.js';
import { loadProject } from '../../src/loading/load.js';
import { kitColorOf, kitColorProblems, kitColors, withKitSeats } from '../../src/project/kits.js';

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

/** Loads a project with these player colours and inventory entries, and setups. */
async function load(colors: string | undefined, entries: string[], setups: string[] = []) {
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
  await mkdir(path.join(dir, 'setups'));
  for (const [i, setup] of setups.entries()) files[`setups/s${i + 1}.yaml`] = setup;
  for (const [file, text] of Object.entries(files)) await writeFile(path.join(dir, file), text);
  return loadProject(dir);
}

const messages = async (colors: string | undefined, entries: string[], setups?: string[]) =>
  (await load(colors, entries, setups)).diagnostics.map((d) => formatDiagnostic(d));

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

describe('setups with player kits', () => {
  const worker = ['  - { component: worker, kit: true, count: 2 }'];
  const forSeats = "kind: setup\nsteps:\n  - { for: seat, place: { kit: '{seat}' }, at: [0, 0] }\n";

  it('seat a player at each colour when a setup for players lists no seats', async () => {
    const result = await load('[red, { color: forest, name: Forest farm }]', worker, [
      forSeats,
      'kind: setup\nsteps:\n  - { place: worker, at: [0, 0] }\n',
    ]);
    expect(result.diagnostics).toEqual([]);
    expect(result.project!.setups.s1!.seats).toEqual([
      { id: 'red', color: 'red' },
      { id: 'forest', name: 'Forest farm', color: 'forest' },
    ]);
    expect(result.project!.setups.s2!.seats).toBeUndefined();
    expect(result.project!.components[0]!.kit).toBe('red');
  });

  it('report a kit placed with no player colours', async () => {
    expect(
      await messages(
        undefined,
        [],
        ['kind: setup\nsteps:\n  - { place: { kit: red }, at: [0, 0] }\n'],
      ),
    ).toEqual([
      'setups/s1.yaml:3:16  error  There are no player colours to place kits of. List them as "playerColors" in trayful.yaml. (at steps[0].place.kit)',
    ]);
  });

  it('report a kit that is no colour, and more players than colours', async () => {
    expect(
      await messages('[red]', worker, [
        'kind: setup\nplayers: { min: 1, max: 2 }\nsteps:\n  - { place: { kit: blue }, at: [0, 0] }\n',
      ]),
    ).toEqual([
      'setups/s1.yaml:2:1  error  2 players need 2 seats; there are 1. Without "seats", there is one for each of the "playerColors" in trayful.yaml. (at players)',
    ]);
    expect(
      await messages('[red]', worker, [
        'kind: setup\nsteps:\n  - { place: { kit: blue }, at: [0, 0], shuffle: true }\n',
      ]),
    ).toEqual([
      'setups/s1.yaml:3:16  error  "blue" is not a player colour. Name one of red, or its number from 1. (at steps[0].place.kit)',
      'setups/s1.yaml:3:41  error  Only a deck can be shuffled. (at steps[0].shuffle)',
    ]);
  });
});

describe('kit seats and colours', () => {
  const colors = kitColors({ playerColors: ['red', 'blue'] });

  it('names a colour by itself or by its number from 1', () => {
    expect(kitColorOf('blue', colors)).toBe('blue');
    expect(kitColorOf('1', colors)).toBe('red');
    expect(kitColorOf('3', colors)).toBeUndefined();
    expect(kitColorOf('green', colors)).toBeUndefined();
  });

  it("leaves a setup's own seats, and a setup without colours, as they are", () => {
    const seats = [{ id: 'north' }];
    const setup = { kind: 'setup' as const, players: 1, seats, steps: [] };
    expect(withKitSeats(setup, colors).seats).toBe(seats);
    expect(withKitSeats({ ...setup, seats: undefined }, []).seats).toBeUndefined();
    expect(withKitSeats({ ...setup, seats: undefined }, colors).seats).toHaveLength(2);
  });
});
