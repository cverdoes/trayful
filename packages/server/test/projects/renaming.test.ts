import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthoringError } from '../../src/projects/authoring.js';
import { renameField, renameImage, renameType } from '../../src/projects/renaming.js';
import { Workspace } from '../../src/projects/workspace.js';
import { examplePath } from '../paths.js';

const example = examplePath('harvest-moon');

let workspace: Workspace;
let dir: string;

beforeEach(async () => {
  dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'trayful-rename-')), 'game');
  await cp(example, dir, { recursive: true, filter: (src) => path.basename(src) !== 'tables' });
  workspace = await Workspace.open(dir, { seed: 1, watch: false });
});

afterEach(() => workspace.close());

const projectId = () => workspace.active.projectId;
const read = (file: string) => readFile(path.join(dir, file), 'utf8');
const componentsOf = (type: string) =>
  workspace.project().components.filter((c) => c.type === type);

describe('renaming a type', () => {
  it('renames it in the library, the inventory and the setups, and nowhere else', async () => {
    const cards = await read('library/cards.yaml');
    const pieces = await read('library/pieces.yaml');
    const farms = await read('setups/2-player-farms.yaml');
    const result = await renameType(workspace, projectId(), 'worker', 'farmer');

    expect(result).toEqual({
      id: 'farmer',
      files: ['library/pieces.yaml', 'inventory.yaml', 'setups/2-player.yaml'],
    });
    expect(await read('library/pieces.yaml')).toBe(
      pieces.replace('accepts: [worker]', 'accepts: [farmer]').replace('id: worker', 'id: farmer'),
    );
    expect(await read('library/cards.yaml')).toBe(cards);
    expect(await read('inventory.yaml')).toContain('  - component: farmer\n');
    expect(await read('setups/2-player.yaml')).toContain('  - place: farmer\n');
    // It places the workers as part of each player's kit, which names no type.
    expect(await read('setups/2-player-farms.yaml')).toBe(farms);
    expect(workspace.project().types.worker).toBeUndefined();
    expect(componentsOf('farmer').map((c) => c.id)).toContain('farmer.red.1');
    expect(componentsOf('worker')).toEqual([]);
  });

  it('renames the component ids and snap targets setups refer to', async () => {
    await renameType(workspace, projectId(), 'score-marker', 'marker');
    expect(await read('library/pieces.yaml')).toContain('accepts: [marker]');
    const setup = await read('setups/2-player.yaml');
    expect(setup).toContain('place: marker.red\n');
    expect(setup).toContain('place: marker.green\n');

    await renameType(workspace, projectId(), 'main-board', 'farm');
    const renamed = await read('setups/2-player.yaml');
    expect(renamed).toContain('at: farm/score-track/0');
    expect(renamed).toContain('to: farm/market,');
    expect(renamed).toContain('place: farm\n');
  });

  it('renames ids in steps for each seat and in places for each player count', async () => {
    const counts = [
      'kind: setup',
      'players: { min: 1, max: 2 }',
      'seats: [{ id: red }, { id: green }]',
      'steps:',
      '  - for: seat',
      '    place: score-marker.{seat}',
      '    at: { 1: main-board/score-track/0, 2: main-board/score-track/1 }',
      '',
    ].join('\n');
    await writeFile(path.join(dir, 'setups', 'counts.yaml'), counts);
    await workspace.reload(projectId());
    await renameType(workspace, projectId(), 'main-board', 'farm');
    await renameType(workspace, projectId(), 'score-marker', 'marker');
    expect(await read('setups/counts.yaml')).toBe(
      counts.replaceAll('main-board', 'farm').replace('score-marker', 'marker'),
    );
  });

  it('renames snap targets named by a component id, as setups must with two boards', async () => {
    const inventory = await read('inventory.yaml');
    await writeFile(
      path.join(dir, 'inventory.yaml'),
      inventory.replace('  - component: main-board', '  - component: main-board\n    count: 2'),
    );
    for (const file of ['setups/2-player.yaml', 'setups/2-player-farms.yaml']) {
      const setup = (await read(file))
        .replaceAll('main-board/', 'main-board.1/')
        .replace('place: main-board\n', 'place: main-board.1\n');
      await writeFile(path.join(dir, file), setup);
    }
    await workspace.reload(projectId());

    await renameType(workspace, projectId(), 'main-board', 'farm');
    const renamed = await read('setups/2-player.yaml');
    expect(renamed).toContain('at: farm.1/score-track/0');
    expect(renamed).toContain('place: farm.1\n');
    expect(renamed).not.toContain('main-board');
  });

  it('renames it in the stacks other components share with it', async () => {
    const pieces = await read('library/pieces.yaml');
    await writeFile(
      path.join(dir, 'library/pieces.yaml'),
      pieces
        .replace(
          '    size: 16\n    is: piece\n    rotates: true\n',
          '    size: 16\n    is: piece\n    rotates: true\n    stackable: true\n',
        )
        .replace(
          '    flippable: true\n    rotates: true\n    stackable: true\n',
          '    flippable: true\n    rotates: true\n    stackable: { with: [worker] }\n',
        ),
    );
    expect(await workspace.reload(projectId())).toEqual([]);
    await renameType(workspace, projectId(), 'worker', 'farmer');
    expect(await read('library/pieces.yaml')).toContain('stackable: { with: [farmer] }');
    expect(workspace.project().types['score-marker']!.stackable).toEqual({ with: ['farmer'] });
  });

  it('refuses ids that are taken, invalid or unknown', async () => {
    const rename = (from: string, to: string) => renameType(workspace, projectId(), from, to);
    await expect(rename('worker', 'd6')).rejects.toThrow(
      'There is already a component "d6"; pick another id.',
    );
    await expect(rename('worker', 'Farmer Joe')).rejects.toThrow(
      /"Farmer Joe" is not a valid id\. Use lowercase letters/,
    );
    await expect(rename('lantern', 'lamp')).rejects.toThrow(AuthoringError);
    expect(workspace.project().types.worker).toBeDefined();
  });
});

describe('renaming a field', () => {
  it('renames the field, its placeholders, the inventory rows and the CSV header', async () => {
    const cards = await read('library/cards.yaml');
    await writeFile(
      path.join(dir, 'library/cards.yaml'),
      cards
        .replace('      cost:', '      # Paid in coins when the card is taken.\n      cost:')
        .replace(
          '        - field: cost\n',
          "        - { text: 'Costs {{ cost }}', at: [5, 80] }\n        - field: cost\n",
        ),
    );
    // A quoted header and Windows line endings, which must come through untouched.
    const csv = (await read('data/actions.csv'))
      .replace('name,cost,', '"name","cost",')
      .replaceAll('\n', '\r\n');
    await writeFile(path.join(dir, 'data/actions.csv'), csv);

    const result = await renameField(workspace, projectId(), 'action-card', {
      from: 'cost',
      to: 'price',
    });

    expect(result).toEqual({
      field: 'price',
      files: ['library/cards.yaml', 'inventory.yaml', 'data/actions.csv'],
    });
    const library = await read('library/cards.yaml');
    expect(library).toContain('# Paid in coins when the card is taken.\n      price: {');
    expect(library).toContain("text: 'Costs {{ price }}'");
    expect(library).toContain('- field: price\n');
    expect(library).not.toContain('cost');
    const inventory = await read('inventory.yaml');
    expect(inventory).toContain('        price: 1\n');
    expect(inventory).toContain('- name: Raid\n        price: 2\n');
    expect(await read('data/actions.csv')).toBe(csv.replace('"cost"', '"price"'));
    for (const card of componentsOf('action-card')) {
      expect(card.data).toHaveProperty('price');
      expect(card.data).not.toHaveProperty('cost');
    }
  });

  it('renames the keys of `each` entries', async () => {
    const flag = [
      '  - id: flag',
      '    size: 10',
      '    is: piece',
      '    fields:',
      '      color: { enum: [red, green] }',
      '    face:',
      "      fill: '{{color}}'",
      '',
    ].join('\n');
    await writeFile(
      path.join(dir, 'library/pieces.yaml'),
      (await read('library/pieces.yaml')) + flag,
    );
    const entry = '  - component: flag\n    each: { color: [red, green] }\n    count: 2\n';
    await writeFile(path.join(dir, 'inventory.yaml'), (await read('inventory.yaml')) + entry);
    await workspace.reload(projectId());

    const result = await renameField(workspace, projectId(), 'flag', {
      from: 'color',
      to: 'colour',
    });
    expect(result.files).toEqual(['library/pieces.yaml', 'inventory.yaml']);
    expect(await read('inventory.yaml')).toContain('each: { colour: [red, green] }\n    count: 2');
    expect(await read('library/pieces.yaml')).toContain("fill: '{{colour}}'");
    expect(componentsOf('flag')[0]!.data).toEqual({ colour: 'red' });
  });

  it('refuses names that are taken, invalid or unknown', async () => {
    const rename = (type: string, from: string, to: string) =>
      renameField(workspace, projectId(), type, { from, to });
    await expect(rename('action-card', 'cost', 'suit')).rejects.toThrow(
      '"action-card" already has a field "suit".',
    );
    await expect(rename('action-card', 'cost', 'count')).rejects.toThrow(/"count" is taken/);
    await expect(rename('action-card', 'cost', '2nd')).rejects.toThrow(
      /"2nd" is not a valid field name/,
    );
    await expect(rename('action-card', 'weight', 'mass')).rejects.toThrow(
      '"action-card" has no field "weight".',
    );
    await expect(rename('lantern', 'a', 'b')).rejects.toThrow('There is no component "lantern".');
  });
});

describe('renaming an image', () => {
  it('renames it in the assets file and on every face that shows it', async () => {
    const pieces = await read('library/pieces.yaml');
    const result = await renameImage(workspace, projectId(), 'dice', 'die-faces');

    expect(result).toEqual({ name: 'die-faces', files: ['assets.yaml', 'library/pieces.yaml'] });
    expect(await read('assets.yaml')).toContain(
      'die-faces: { file: assets/dice.svg, rows: 2, cols: 3 }',
    );
    expect(await read('library/pieces.yaml')).toBe(
      pieces.replace('image: dice', 'image: die-faces'),
    );
    expect(workspace.project().assets.images['die-faces']?.rows).toBe(2);
  });

  it('renames a sheet named as `asset`, and an advanced layer naming it', async () => {
    const cards = (await read('library/cards.yaml'))
      .replace('image: card-back', 'image: { asset: card-back, tile: 0 }')
      .replace("{ image: '{{art}}'", '{ image: card-back');
    await writeFile(path.join(dir, 'library/cards.yaml'), cards);
    await workspace.reload(projectId());

    await renameImage(workspace, projectId(), 'card-back', 'back');
    expect(await read('library/cards.yaml')).toBe(
      cards
        .replace('image: { asset: card-back, tile: 0 }', 'image: { asset: back, tile: 0 }')
        .replace('{ image: card-back', '{ image: back'),
    );
  });

  it('refuses names that are taken, invalid or unknown', async () => {
    const rename = (from: string, to: string) => renameImage(workspace, projectId(), from, to);
    await expect(rename('dice', 'board')).rejects.toThrow('An image is already called "board"');
    await expect(rename('dice', 'Dice!')).rejects.toThrow(/is not a usable name/);
    await expect(rename('meeple', 'pawn')).rejects.toThrow('No image is called "meeple".');
  });
});
