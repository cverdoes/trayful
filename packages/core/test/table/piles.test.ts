import { loadProject, type ComponentSpec, type ResolvedProject } from '@trayful/formats';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTable } from '../../src/setup/index.js';
import { checkIntegrity, type Piece, type Stack, type TableState } from '../../src/table/state.js';
import { syncTable } from '../../src/table/sync.js';
import { examplePath } from '../paths.js';

let piecepack: ResolvedProject;
let harvest: ResolvedProject;

beforeAll(async () => {
  const [a, b] = await Promise.all([
    loadProject(examplePath('piecepack')),
    loadProject(examplePath('harvest-moon')),
  ]);
  if (!a.project || !b.project) throw new Error('example project failed to load');
  piecepack = a.project;
  harvest = b.project;
});

const box = (project: ResolvedProject) =>
  createTable(project, { name: 'test', seed: 42, setup: false });
const stack = (s: TableState, id: string) => s.objects[id] as Stack | undefined;
const piece = (s: TableState, id: string) => s.objects[id] as Piece;
const ofType = (project: ResolvedProject, type: string) =>
  project.components.filter((c) => c.type === type).map((c) => c.id);

describe('copies of a stackable component outside any deck', () => {
  it('come out of the box as one unnamed pile, the first on top', () => {
    const table = box(piecepack);
    const coins = ofType(piecepack, 'coin');
    const pile = stack(table, 'pile:coin')!;
    expect(pile.name).toBeUndefined();
    expect(pile.items).toEqual([...coins].reverse());
    expect(coins.every((id) => piece(table, id).parent === 'pile:coin')).toBe(true);
    expect(stack(table, 'pile:tile')!.items).toHaveLength(24);
    expect(checkIntegrity(table)).toEqual([]);
  });

  it('stay loose for a setup to place, and what it leaves piles up below', () => {
    const setup = {
      kind: 'setup' as const,
      file: '',
      steps: [{ place: 'tile.suns-null', at: [0, 0] as [number, number] }],
    };
    const table = createTable(
      { ...piecepack, setups: { custom: setup } },
      { name: 'test', seed: 42, setup: 'custom' },
    );
    const placed = piece(table, 'tile.suns-null');
    expect(placed.parent).toBeUndefined();
    expect(placed.pos).toEqual([0, 0]);
    const tiles = stack(table, 'pile:tile')!;
    expect(tiles.items).toHaveLength(23);
    expect(tiles.pos[1]).toBeGreaterThan(placed.pos[1]);
    expect(stack(table, 'pile:coin')!.items).toHaveLength(24);
    expect(checkIntegrity(table)).toEqual([]);
  });

  it("pile up for each player's kit, on that kit's rows", () => {
    const extra = { id: 'score-marker.red.2', type: 'score-marker', data: {}, kit: 'red' };
    const table = box({ ...harvest, components: [...harvest.components, extra] });
    expect(stack(table, 'pile:score-marker:red')!.items).toEqual([extra.id, 'score-marker.red']);
    // A lone copy has nothing to pile up with.
    expect(piece(table, 'score-marker.green').parent).toBeUndefined();
    const y = (id: string) => table.objects[id]!.pos[1];
    const outsideKits = harvest.components.filter((c) => !c.kit && !c.deck).map((c) => c.id);
    expect(y('pile:score-marker:red')).toBeGreaterThan(Math.max(...outsideKits.map(y)));
    expect(y('pile:score-marker:red')).toBeLessThan(y('score-marker.green'));
  });
});

describe('a table following the inventory', () => {
  const coin = (id: string): ComponentSpec => ({ id, type: 'coin', data: {} });
  const following = (table: TableState, components: ComponentSpec[]) =>
    syncTable(table, { ...piecepack, components });

  it('puts new copies at the bottom of their pile', () => {
    const synced = following(box(piecepack), [...piecepack.components, coin('coin.new')]);
    expect(stack(synced, 'pile:coin')!.items[0]).toBe('coin.new');
    expect(piece(synced, 'coin.new').parent).toBe('pile:coin');
    expect(checkIntegrity(synced)).toEqual([]);
  });

  it('starts a pile for new copies when theirs is no longer on the table, unless there is one', () => {
    const empty = { ...box(piecepack), objects: {} };
    const two = following(empty, [coin('coin.a'), coin('coin.b')]);
    expect(stack(two, 'pile:coin')!.items).toEqual(['coin.b', 'coin.a']);
    expect(checkIntegrity(two)).toEqual([]);
    const one = following(empty, [coin('coin.a')]);
    expect(stack(one, 'pile:coin')).toBeUndefined();
    expect(piece(one, 'coin.a').parent).toBeUndefined();
  });
});
