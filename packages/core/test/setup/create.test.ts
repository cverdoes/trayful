import { loadProject, type ResolvedProject } from '@trayful/formats';
import type { SetupStep, SetupSurface } from '@trayful/formats/browser';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createTable,
  keepSeats,
  SetupError,
  setupToRepeat,
  startOver,
} from '../../src/setup/index.js';
import { TableEngine } from '../../src/engine.js';
import {
  checkIntegrity,
  handOf,
  type Piece,
  type Stack,
  type TableState,
} from '../../src/table/state.js';
import { describeTable } from '../../src/views/describe.js';
import { viewFor } from '../../src/views/privacy.js';
import { CENTRE, surfacesOf } from '../../src/table/surfaces.js';
import { examplePath } from '../paths.js';

const example = examplePath('harvest-moon');

let project: ResolvedProject;

beforeAll(async () => {
  const result = await loadProject(example);
  if (!result.project) throw new Error('example project failed to load');
  project = result.project;
});

const boxed = { name: 'test', seed: 42, setup: false } as const;
const box = () => createTable(project, boxed);

/** Runs steps as a setup called "custom" on a table fresh out of the box. */
function run(...steps: SetupStep[]): TableState {
  return runWith(undefined, ...steps);
}

/** The same, for a setup that makes surfaces first. */
function runWith(surfaces: SetupSurface[] | undefined, ...steps: SetupStep[]): TableState {
  const setup = { kind: 'setup' as const, file: '', steps, ...(surfaces ? { surfaces } : {}) };
  return createTable({ ...project, setups: { custom: setup } }, { ...boxed, setup: 'custom' });
}

const piece = (s: TableState, id: string) => s.objects[id] as Piece;

describe('createTable', () => {
  it("uses the manifest's setup unless told otherwise", () => {
    const table = createTable(project, { name: 'test', seed: 42 });
    expect(piece(table, 'main-board').pos).toEqual([0, 0]);
    expect(checkIntegrity(table)).toEqual([]);
  });

  it('names the known setups when asked for an unknown one', () => {
    expect(() => createTable(project, { name: 'test', seed: 42, setup: 'solo' })).toThrow(
      'Unknown setup "solo". Known setups: 2-player-farms, 2-player.',
    );
    expect(() =>
      createTable({ ...project, setups: {} }, { name: 'test', seed: 42, setup: 'solo' }),
    ).toThrow('The project has no setups.');
  });
});

describe('the setup a table remembers', () => {
  const setups = ['2-player', '2-player-farms'];

  it('is the one it was made from, or false for none, so it starts over the same way', () => {
    const farms = createTable(project, { name: 'test', seed: 1, setup: '2-player-farms' });
    expect(farms.setup).toEqual({ name: '2-player-farms', players: 2 });
    expect(setupToRepeat(farms, setups)).toEqual({ setup: '2-player-farms', players: 2 });
    expect(createTable(project, { name: 'test', seed: 1 }).setup).toEqual({ name: '2-player' });
    const rows = createTable(project, { name: 'test', seed: 1, setup: false });
    expect(setupToRepeat(rows, setups)).toEqual({ setup: false });
    expect(startOver(farms, project, { seed: 42 }).surfaces?.map((s) => s.id)).toEqual([
      'red',
      'green',
    ]);
    expect(startOver(farms, project, { seed: 42, setup: false }).setup).toBe(false);
  });

  it("falls back to the manifest's when the table does not say, or its setup is gone", () => {
    expect(setupToRepeat({}, setups)).toEqual({});
    expect(setupToRepeat({ setup: { name: 'solo' } }, setups)).toEqual({});
    const plain = createTable(
      { ...project, manifest: { ...project.manifest, setup: undefined } },
      {
        name: 'test',
        seed: 42,
      },
    );
    expect(plain.setup).toBeUndefined();
  });
});

describe('applySetup', () => {
  it('refuses an unknown setup', () => {
    expect(() => createTable(project, { ...boxed, setup: 'solo' })).toThrow(SetupError);
  });

  it('takes a card out of its deck, rotated and turned as asked', () => {
    const table = run({ place: 'action-card.harvest.1', at: [100, 100], rot: 90, face: 'up' });
    const card = piece(table, 'action-card.harvest.1');
    expect(card).toMatchObject({ pos: [100, 100], rot: 90, face: 'up' });
    expect(card.parent).toBeUndefined();
    expect((table.objects['deck:actions'] as Stack).items).not.toContain(card.id);
  });

  it('lays out at an angle what players cannot turn', () => {
    expect(piece(run({ place: 'd6.1', at: [0, 0], rot: 45 }), 'd6.1').rot).toBe(45);
  });

  it('moves what the setup did not use below what it placed', () => {
    const table = run({ place: 'main-board', at: [0, 0] });
    const board = piece(table, 'main-board');
    expect(board.locked).toBeUndefined();
    expect(piece(table, 'coins').pos[1]).toBeGreaterThan(board.pos[1]);
  });

  it('locks what a step places when it says lock', () => {
    const table = run({ place: 'main-board', at: [0, 0], lock: true });
    expect(piece(table, 'main-board').locked).toBe(true);
    expect(piece(run({ place: 'worker', at: [0, 0], lock: true }), 'worker.red.3').locked).toBe(
      true,
    );
  });

  it('places a locked piece again, and keeps it locked', () => {
    const table = run(
      { place: 'main-board', at: [0, 0], lock: true },
      { place: 'main-board', at: [100, 50] },
    );
    expect(piece(table, 'main-board')).toMatchObject({ pos: [100, 50], locked: true });
  });

  it('deals one card to each of the first spots of a snap target', () => {
    const table = run(
      { place: 'main-board', at: [0, 0] },
      { shuffle: 'actions' },
      { deal: { from: 'actions', to: 'main-board/market', count: 2, face: 'up' } },
    );
    const dealt = Object.values(table.objects).filter((o) =>
      o.snap?.startsWith('main-board/market'),
    );
    expect(dealt.map((o) => o.snap).sort()).toEqual(['main-board/market/0', 'main-board/market/1']);
  });

  it('draws to a single place', () => {
    const table = run({ deal: { from: 'actions', to: [500, 0], count: 3 } });
    expect(Object.values(table.objects).some((o) => o.kind === 'stack' && o.pos[0] === 500)).toBe(
      true,
    );
  });

  it('says which step failed, and why', () => {
    const cases: [SetupStep[], string][] = [
      [[{ shuffle: 'events' }], 'step 1: Deck "events" is not on the table any more.'],
      [[{ place: 'lantern', at: [0, 0] }], 'step 1: No "lantern" left to place.'],
      [[{ place: 'coins', at: [0, 0], face: 'down' }], 'step 1: "coins" has only one side.'],
      [
        [
          { place: 'main-board', at: [0, 0] },
          { deal: { from: 'actions', to: 'main-board/market', count: 6 } },
        ],
        'step 2: "main-board/market" has 5 spots; cannot deal 6 cards.',
      ],
      [[{ place: 'worker', at: 'nowhere/spot' }], 'step 1: No piece "nowhere" on the table.'],
    ];
    for (const [steps, message] of cases) {
      expect(() => run(...steps)).toThrow(message);
    }
  });
});

describe('a table out of the box', () => {
  it("lays each player's kit out on rows of its own, below everything else", () => {
    const table = box();
    const ys = (match: (id: string) => boolean) =>
      Object.values(table.objects)
        .filter((o) => !(o.kind === 'piece' && o.parent) && match(o.id))
        .map((o) => o.pos[1]);
    const kit = (color: string) => (id: string) =>
      id.endsWith(`.${color}`) || id.includes(`.${color}.`);
    const others = ys((id) => !kit('red')(id) && !kit('green')(id));
    const red = ys(kit('red'));
    const green = ys(kit('green'));
    expect(red).toHaveLength(6);
    expect(Math.max(...others)).toBeLessThan(Math.min(...red));
    expect(Math.max(...red)).toBeLessThan(Math.min(...green));
  });
});

describe('setups with surfaces', () => {
  const surfaces: SetupSurface[] = [
    { id: 'red', name: 'Red player', seat: true },
    { id: 'blue', seat: true, color: 'lake' },
    { id: 'discard' },
  ];

  it('makes its surfaces first, in tile order', () => {
    const table = runWith(surfaces);
    expect(table.surfaces).toEqual([
      { id: 'red', name: 'Red player', seat: true },
      { id: 'blue', name: 'blue', seat: true, color: 'lake' },
      { id: 'discard', name: 'discard' },
    ]);
    expect(checkIntegrity(table)).toEqual([]);
  });

  it('places at a position on a surface, or in free room there', () => {
    const table = runWith(
      surfaces,
      { place: 'worker.red.1', at: [10, 20], surface: 'red' },
      { place: 'worker.red.2', at: 'surface:blue' },
    );
    expect(piece(table, 'worker.red.1')).toMatchObject({ surface: 'red', pos: [10, 20] });
    expect(piece(table, 'worker.red.2').surface).toBe('blue');
  });

  it('places every piece whose id starts with a name, such as all red workers', () => {
    const table = runWith(surfaces, { place: 'worker.red', at: [0, 0], surface: 'red' });
    const red = Object.values(table.objects).filter((o) => o.id.startsWith('worker.red.'));
    expect(red).toHaveLength(5);
    expect(red.every((o) => o.surface === 'red')).toBe(true);
    expect(piece(table, 'worker.green.1').surface).toBeUndefined();
  });

  it("places what is left of a player's kit, named by its colour or its number", () => {
    const table = runWith(
      surfaces,
      { place: 'worker.red.1', at: [0, 0] },
      { place: { kit: 'red' }, at: [0, 0], surface: 'red' },
      { place: { kit: '2' }, at: [0, 0], surface: 'blue' },
    );
    const on = (surface: string) =>
      Object.values(table.objects)
        .filter((o) => o.surface === surface)
        .map((o) => o.id)
        .sort();
    expect(on('red')).toEqual([
      'score-marker.red',
      'worker.red.2',
      'worker.red.3',
      'worker.red.4',
      'worker.red.5',
    ]);
    expect(on('blue')).toEqual([
      'score-marker.green',
      ...[1, 2, 3, 4, 5].map((n) => `worker.green.${n}`),
    ]);
    expect(piece(table, 'worker.red.1').surface).toBeUndefined();
  });

  it('says when a kit is not a player colour, or has nothing left to place', () => {
    expect(() => run({ place: { kit: 'blue' }, at: [0, 0] })).toThrow(
      /step 1: "blue" is not a player colour/,
    );
    expect(() =>
      run({ place: { kit: 'red' }, at: [0, 0] }, { place: { kit: '1' }, at: [0, 0] }),
    ).toThrow(/step 2: Nothing of the red kit is left to place/);
  });

  it('deals cards onto a surface', () => {
    const table = runWith(surfaces, {
      deal: { from: 'actions', to: [0, 0], count: 2, face: 'up', surface: 'discard' },
    });
    const dealt = Object.values(table.objects).find(
      (o) => o.kind === 'stack' && o.surface === 'discard',
    ) as Stack;
    expect(dealt.items).toHaveLength(2);
  });

  it('leaves what it does not use below the layout on the Centre', () => {
    const table = runWith(surfaces, { place: 'main-board', at: [0, 0] });
    const leftovers = Object.values(table.objects).filter(
      (o) => o.kind === 'piece' && !o.parent && o.id !== 'main-board',
    );
    expect(leftovers.every((o) => o.surface === undefined)).toBe(true);
  });

  it('says which step names an unknown surface, or a surface with a named place', () => {
    expect(() =>
      runWith(surfaces, { place: 'worker.red.1', at: [0, 0], surface: 'green' }),
    ).toThrow(/step 1: .*green/);
    expect(() =>
      runWith(surfaces, { place: 'worker.red.1', at: 'main-board/supply', surface: 'red' }),
    ).toThrow(/step 1: "surface" goes with an \[x, y\] position/);
    expect(() =>
      runWith(surfaces, {
        deal: { from: 'actions', to: 'main-board/market', count: 2, surface: 'red' },
      }),
    ).toThrow(/step 1: "surface" goes with an \[x, y\] position/);
    expect(() => runWith([{ id: 'centre' }])).toThrow(/surface "centre"/);
  });
});

describe('keepSeats', () => {
  const seated = (surfaces: TableState['surfaces']): TableState => ({ ...box(), surfaces });

  it('seats players where they sat before, at seats the new table also has', () => {
    const before = seated([
      { id: 'red', name: 'Red', seat: true, player: 'ann' },
      { id: 'blue', name: 'Blue', seat: true, player: 'bo' },
    ]);
    const fresh = seated([
      { id: 'red', name: 'Red', seat: true },
      { id: 'green', name: 'Green', seat: true },
    ]);
    expect(keepSeats(before, fresh, project.types).surfaces).toEqual([
      { id: 'red', name: 'Red', seat: true, player: 'ann' },
      { id: 'green', name: 'Green', seat: true },
    ]);
  });

  it('seats nobody at a surface that is no longer a seat, or on a table without surfaces', () => {
    const before = seated([{ id: 'red', name: 'Red', seat: true, player: 'ann' }]);
    const fresh = seated([{ id: 'red', name: 'Red' }]);
    expect(keepSeats(before, fresh, project.types)).toEqual(fresh);
    expect(keepSeats(before, box(), project.types)).toEqual(box());
  });
});

describe('setups for a number of players', () => {
  const counted = {
    kind: 'setup' as const,
    file: '',
    players: { min: 1, max: 2 },
    seats: [
      { id: 'red', name: 'Red farm' },
      { id: 'green', name: 'Green farm' },
    ],
    steps: [
      { place: 'main-board', at: [0, 0] as [number, number] },
      {
        for: 'seat' as const,
        place: 'worker.{seat}',
        at: [0, 0] as [number, number],
        surface: '{seat}' as const,
      },
      { deal: { from: 'actions', to: 'main-board/market', count: { 1: 2, 2: 4 } } },
    ],
  };
  const withCounted = () => ({ ...project, setups: { ...project.setups, counted } });
  const make = (players?: number) =>
    createTable(withCounted(), { name: 'test', seed: 7, setup: 'counted', players });
  const seatIds = (s: TableState) => surfacesOf(s).map((x) => x.id);
  const onMarket = (s: TableState) =>
    Object.values(s.objects).filter((o) => o.snap?.startsWith('main-board/market')).length;

  it('makes the seats in play and runs steps for each, with the values for the count', () => {
    const one = make();
    expect(one.setup).toEqual({ name: 'counted', players: 1 });
    expect(seatIds(one)).toEqual([CENTRE, 'red']);
    expect(piece(one, 'worker.red.1').surface).toBe('red');
    expect(piece(one, 'worker.green.1').surface).toBeUndefined();
    expect(onMarket(one)).toBe(2);

    const two = make(2);
    expect(seatIds(two)).toEqual([CENTRE, 'red', 'green']);
    expect(piece(two, 'worker.green.1').surface).toBe('green');
    expect(onMarket(two)).toBe(4);
    expect(checkIntegrity(two)).toEqual([]);
  });

  it('refuses a count the setup is not for, and says why', () => {
    expect(() => make(3)).toThrow('Setup "counted": This setup is for 1 to 2 players, not 3.');
  });

  it('starts over for as many players, keeping players in the seats they took', () => {
    const one = make();
    const seated = { ...one, surfaces: one.surfaces!.map((s) => ({ ...s, player: 'ann' })) };
    expect(startOver(seated, withCounted(), { seed: 42 }).setup).toEqual({
      name: 'counted',
      players: 1,
    });
    const two = startOver(seated, withCounted(), { seed: 42, players: 2 });
    expect(surfacesOf(two).find((s) => s.id === 'red')?.player).toBe('ann');

    const atGreen = { ...two, surfaces: [{ ...two.surfaces![1]!, player: 'bo' }] };
    expect(seatIds(startOver(atGreen, withCounted(), { seed: 42, players: 1 }))).toEqual([
      CENTRE,
      'green',
    ]);
  });
});

describe('dealing into the hands of seats', () => {
  const dealt = {
    kind: 'setup' as const,
    file: '',
    players: { min: 1, max: 2 },
    seats: [{ id: 'red' }, { id: 'green' }],
    steps: [{ for: 'seat' as const, deal: { from: 'actions', to: 'hand', count: 2 } }],
  };
  const withDealt = () => ({ ...project, setups: { ...project.setups, dealt } });
  const make = () =>
    createTable(withDealt(), { name: 'test', seed: 3, setup: 'dealt', players: 2 });
  const held = (s: TableState, hand: string) => handOf(s, hand).map((p) => p.id);
  const aliases = { alias: (id: string) => `hidden-${id}`, resolve: () => undefined };

  it('keeps the cards at an empty seat, hidden from everyone, until someone sits there', () => {
    const table = make();
    expect(held(table, 'seat:red')).toHaveLength(2);
    expect(held(table, 'seat:green')).toHaveLength(2);
    for (const viewer of ['ann', 'claude', undefined]) {
      const seen = viewFor(table, viewer, aliases, project.types);
      expect(seen.hands).toEqual({ 'seat:red': 2, 'seat:green': 2 });
      expect(Object.keys(seen.objects).some((id) => id.startsWith('action-card'))).toBe(false);
    }

    expect(describeTable(table, project.types, { viewer: 'claude' })).toContain(
      'Waiting at empty seats for whoever sits there (hidden): green 2, red 2',
    );
    expect(describeTable(table, project.types)).toContain('Set up with "dealt" for 2 players.');

    const engine = new TableEngine(table, project.types);
    engine.dispatch({ type: 'sit', surface: 'red', player: 'ann' }, 'ann');
    expect(held(engine.state, 'ann')).toEqual(held(table, 'seat:red'));
    expect(held(engine.state, 'seat:red')).toEqual([]);
    engine.undo('ann');
    expect(held(engine.state, 'seat:red')).toHaveLength(2);
  });

  it('deals straight into the hands of players who sit there when the table starts over', () => {
    const table = make();
    const seated = { ...table, surfaces: table.surfaces!.map((s) => ({ ...s, player: 'ann' })) };
    const again = startOver(seated, withDealt(), { seed: 42 });
    expect(held(again, 'ann')).toHaveLength(4);
    expect(checkIntegrity(again)).toEqual([]);
  });

  it('refuses to deal into a hand outside a step for each seat', () => {
    const lone = { ...dealt, steps: [{ deal: { from: 'actions', to: 'hand', count: 2 } }] };
    expect(() =>
      createTable({ ...project, setups: { lone } }, { name: 'test', seed: 42, setup: 'lone' }),
    ).toThrow('step 1: "to: hand" deals into the hands of the seats in play');
  });
});
