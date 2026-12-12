// The files an author writes besides libraries and assets: the manifest, the inventory and setups.
import { z } from 'zod';
import {
  FORMAT_VERSION,
  LEGACY_FORMAT,
  ProjectPath,
  SheetLink,
  Slug,
  Vec2,
  Scalar,
  FaceSide,
  SurfaceColor,
} from './common.js';

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

export const PlaytestQuestion = z
  .strictObject({
    text: z.string().min(1).max(200).describe('The question, as players see it.'),
    answer: z
      .enum(['rating', 'text', 'choice'])
      .optional()
      .describe(
        'How players answer: `rating` from 1 to 5, `text` in their own words (the default), or `choice` of the `options`.',
      ),
    options: z
      .array(z.string().min(1))
      .min(2)
      .max(10)
      .optional()
      .describe('With `answer: choice`: what players choose from.'),
  })
  .refine((q) => (q.answer === 'choice') === !!q.options, {
    error: 'A question has `options` exactly when its `answer` is `choice`.',
    path: ['options'],
  })
  .meta({ id: 'PlaytestQuestion', description: 'A question players answer when a playtest ends.' });

export const PlaytestSettings = z
  .strictObject({
    questions: z
      .array(PlaytestQuestion)
      .max(10)
      .optional()
      .describe(
        'Asked of everyone who played when a playtest ends. Default: how much they enjoyed it (a rating), whether anything was confusing, and what they would change first. `[]` asks nothing.',
      ),
    anonymous: z
      .boolean()
      .optional()
      .describe('Leave out who gave each answer when it is written to the log. Default `false`.'),
  })
  .meta({ id: 'PlaytestSettings', description: 'What happens when a playtest ends.' });

export const PlayerColor = z
  .union([
    Slug,
    z.strictObject({
      color: Slug.describe(
        "A name from the assets file's colours, such as `red`, or a CSS colour name.",
      ),
      name: z
        .string()
        .min(1)
        .max(40)
        .optional()
        .describe('Name shown for it. Default: the colour.'),
    }),
  ])
  .meta({
    id: 'PlayerColor',
    description:
      "One player's colour: a name from the assets file's colours, such as `red`, or a CSS colour name, or `{ color, name }` to give it a name of its own.",
  });

export const ManifestFile = z
  .strictObject({
    name: z.string().min(1).describe('Name of the prototype.'),
    format: z
      .literal(FORMAT_VERSION)
      .describe(
        `File format version, \`${FORMAT_VERSION}\`. Projects in \`${LEGACY_FORMAT}\` still open; \`trayful migrate\` rewrites them.`,
      ),
    version: z
      .string()
      .optional()
      .describe('Your own version label for the prototype, e.g. `0.3`.'),
    description: z.string().optional(),
    units: z
      .literal('mm')
      .optional()
      .describe('Unit for all sizes and positions. Only `mm` for now.'),
    assets: ProjectPath.optional().describe(
      'Path to the assets file. Default `assets.yaml`, when the project has one.',
    ),
    libraries: z
      .array(ProjectPath)
      .min(1)
      .describe('Library files to load, as paths or glob patterns relative to the project folder.'),
    inventory: ProjectPath.describe('Path to the inventory file.'),
    setups: z
      .array(ProjectPath)
      .optional()
      .describe('Setup files, as paths or globs. Default `["setups/*.yaml"]`.'),
    rules: z
      .array(ProjectPath)
      .optional()
      .describe(
        'Rules and player aids, as Markdown files: paths or globs. Default `["rules/*.md"]`. See [Rules and player aids](rules.md).',
      ),
    setup: z
      .string()
      .optional()
      .describe(
        'Setup a new table starts from, by file name without `.yaml` (e.g. `2-player`). Default: everything laid out in rows.',
      ),
    playerColors: z
      .array(PlayerColor)
      .min(1)
      .max(12)
      .optional()
      .describe(
        'The colours of the player kits, in seat order. Each inventory entry with `kit: true` makes one set of its components in each colour. See [Player kits](players-and-hands.md#player-kits).',
      ),
    playtest: PlaytestSettings.optional().describe(
      'The questions players answer when a playtest ends, and whether their answers keep their names.',
    ),
  })
  .meta({
    id: 'Manifest',
    title: 'Trayful project manifest',
    description: 'The `trayful.yaml` file at the root of a project folder.',
  });

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

export const InventoryRow = z.record(z.string(), Scalar).meta({
  id: 'InventoryRow',
  description:
    "Field values for one design. Keys are the component's fields (including `tile` when it picks its own tile), plus optional `copies` (how many to make, default the entry's `count`, else 1; `count` is its older name) and `id` (a stable id prefix). A component's own field named `copies` keeps its name, and then `count` gives copies.",
});

export const InventoryEntry = z
  .strictObject({
    component: z.string().describe('Component id from a library.'),
    count: z
      .int()
      .positive()
      .optional()
      .describe('Copies of each design in this entry. Default 1.'),
    deck: Slug.optional().describe(
      'Group these components into a named deck that spawns as one stack.',
    ),
    data: z
      .record(z.string(), Scalar)
      .optional()
      .describe('Field values shared by every component in this entry.'),
    items: z
      .array(InventoryRow)
      .optional()
      .describe('One row per design, each with its own field values.'),
    from: ProjectPath.optional().describe(
      'CSV file with one row per design. The header row names the fields; a `copies` column says how many of a row to make (`count` is its older name).',
    ),
    sheet: SheetLink.optional().describe(
      "Google Sheets link the CSV file in `from` is pulled from, replacing its rows. The sheet must be shared so anyone with the link can view it; the tab is the link's `gid`, or the first tab.",
    ),
    each: z
      .record(z.string(), z.array(Scalar).min(1))
      .optional()
      .describe(
        'Make one design per combination of these field values, e.g. `{ color: [red, blue] }`.',
      ),
    kit: z
      .boolean()
      .optional()
      .describe(
        "Part of the player kit: one set of this entry's components for each of the manifest's `playerColors`, and `count` is copies per player. Each gets its colour as `player`, for `{{player}}` on its faces. Not with `each`.",
      ),
  })
  .meta({
    id: 'InventoryEntry',
    description:
      'A group of components of one kind. Use at most one of `items`, `from` or `each`; with none, the entry is one design. `sheet` goes with `from`.',
  });

export const InventoryFile = z
  .strictObject({
    kind: z.literal('inventory').describe('Marks this file as an inventory.'),
    components: z.array(InventoryEntry).describe('Everything in the box.'),
  })
  .meta({
    id: 'Inventory',
    title: 'Trayful inventory',
    description: 'The physical contents of the box: which components exist and how many.',
  });

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export const Target = z.union([Vec2, z.string()]).meta({
  id: 'Target',
  description:
    "Where something goes: an `[x, y]` position (on the Centre, or on the step's `surface`), a drop area as `component/area` or `component/area/index` (e.g. `main-board/market/2`), or `surface:<id>` for free room on a surface.",
});

const OnSurface = z
  .union([Slug, z.literal('{seat}')])
  .describe(
    "Surface an `[x, y]` position in `at` or `to` is on, from the setup's `surfaces` or `seats`, or `{seat}` for the seat a `for` step is repeated for. Default: the Centre.",
  );

/** The most players a setup can be for. */
export const MAX_PLAYERS = 12;

const PlayerCount = z.int().min(1).max(MAX_PLAYERS);

/** A value that can differ by player count: one value, or one for each count, such as `{ 2: 4, 3: 5 }`. */
function perCount<T extends z.ZodType>(value: T) {
  return z.union([value, z.record(z.string().regex(/^\d+$/), value)]);
}

export const SetupPlayers = z
  .union([PlayerCount, z.strictObject({ min: PlayerCount, max: PlayerCount })])
  .meta({
    id: 'SetupPlayers',
    description:
      'How many players the setup is for: a number, or `{ min, max }` for a range. A new table is set up for `min` players unless asked for another count.',
  });

export const SetupSeat = z
  .strictObject({
    id: Slug.describe("Seat id, which `{seat}` stands for in a `for` step's text."),
    name: z.string().min(1).optional().describe('Name shown on its tile. Default: the id.'),
    color: SurfaceColor.optional(),
  })
  .meta({
    id: 'SetupSeat',
    description:
      'A place for one player: a surface they can sit at. A table gets the seats in play only, the ones players sit at first and then the first free ones, one for each player.',
  });

/** What every kind of step may say about when it runs. */
const StepRuns = {
  for: z
    .enum(['seat', 'other-seats'])
    .optional()
    .describe(
      'Repeat the step for each seat in play (`seat`) or each seat not in play (`other-seats`), in the order of `seats`. In its text, `{seat}` stands for the seat id and `{n}` for its number in `seats`, from 1.',
    ),
  players: z
    .array(PlayerCount)
    .min(1)
    .optional()
    .describe('Run the step only with these player counts, such as `[3, 4]`.'),
};

export const SetupSurface = z
  .strictObject({
    id: Slug.describe("Surface id, used in `surface:` targets and steps' `surface`."),
    name: z.string().min(1).optional().describe('Name shown on its tile. Default: the id.'),
    seat: z.boolean().optional().describe('Whether a player can sit here, such as a player area.'),
    color: SurfaceColor.optional(),
  })
  .meta({
    id: 'SetupSurface',
    description: 'A surface the table starts with besides the Centre, in tile order.',
  });

const Ref = z
  .union([
    z.string(),
    z.strictObject({ deck: z.string() }),
    z.strictObject({
      kit: z
        .string()
        .describe(
          "A player colour from the manifest's `playerColors`, or its number among them from 1. `{seat}` names it in a `for: seat` step when the seats are the player colours.",
        ),
    }),
  ])
  .describe(
    "A component id from a library (places every one of them in the inventory), the id of one of them, the start of their ids up to a dot (`worker.red` places `worker.red.1`, `worker.red.2`, …), `{ deck: <name> }`, or `{ kit: <colour> }` for that player's kit: every component of it no earlier step has placed.",
  );

export const PlaceStep = z
  .strictObject({
    place: Ref,
    at: perCount(Target).describe(
      'Where it goes, or a place for each player count, such as `{ 2: [0, 0], 3: [100, 0] }`.',
    ),
    face: FaceSide.optional().describe('Turn face up or down.'),
    surface: OnSurface.optional(),
    rot: z.number().optional().describe('Rotation in degrees.'),
    shuffle: z.boolean().optional().describe('Shuffle a deck after placing it.'),
    lock: z
      .boolean()
      .optional()
      .describe('Lock it in place, as a board usually is once it is where it belongs.'),
    ...StepRuns,
  })
  .meta({ id: 'PlaceStep', description: 'Put components or a deck somewhere on the table.' });

export const DealStep = z
  .strictObject({
    deal: z.strictObject({
      from: z.string().describe('Deck name.'),
      to: perCount(Target).describe(
        "A snap target fills its spots in order; a position stacks the cards. In a `for: seat` step, `hand` deals into the seat's hand: the cards wait there, hidden, for whoever sits at the seat. Or a place for each player count.",
      ),
      count: perCount(z.int().positive()).describe(
        'Number of cards to deal, or a number for each player count, such as `{ 2: 4, 3: 5 }`.',
      ),
      face: FaceSide.optional(),
      surface: OnSurface.optional(),
    }),
    ...StepRuns,
  })
  .meta({ id: 'DealStep', description: 'Deal cards from the top of a deck.' });

export const ShuffleStep = z
  .strictObject({ shuffle: z.string().describe('Deck name.'), ...StepRuns })
  .meta({ id: 'ShuffleStep', description: 'Shuffle a deck.' });

export const SetupStep = z.union([PlaceStep, DealStep, ShuffleStep]).meta({
  id: 'SetupStep',
  description: 'One setup instruction: `place`, `deal` or `shuffle` decides the kind.',
});

export const SetupFile = z
  .strictObject({
    kind: z.literal('setup').describe('Marks this file as a setup.'),
    name: z.string().optional().describe('Display name. Default: the file name.'),
    description: z.string().optional(),
    players: SetupPlayers.optional(),
    seats: z
      .array(SetupSeat)
      .optional()
      .describe(
        "Seats for the players, in order. Those in play come first among the surfaces, made before the steps run. With no `players`, the setup is for as many players as it has seats. With `players` or a `for` step, and no seats, there is one seat for each of the manifest's `playerColors`, with the colour as its id.",
      ),
    surfaces: z
      .array(SetupSurface)
      .optional()
      .describe(
        'Surfaces besides the Centre and the seats, such as a box for what is not played, made before the steps run. Default: only the Centre.',
      ),
    steps: z.array(SetupStep).describe('Run in order on an empty table.'),
  })
  .meta({
    id: 'Setup',
    title: 'Trayful setup',
    description: 'A scripted starting layout that a table can be reset to.',
  });

export type PlaytestQuestion = z.infer<typeof PlaytestQuestion>;
export type PlayerColor = z.infer<typeof PlayerColor>;
export type ManifestFile = z.infer<typeof ManifestFile>;
export type InventoryEntry = z.infer<typeof InventoryEntry>;
export type InventoryFile = z.infer<typeof InventoryFile>;
export type SetupStep = z.infer<typeof SetupStep>;
export type SetupSurface = z.infer<typeof SetupSurface>;
export type SetupSeat = z.infer<typeof SetupSeat>;
export type SetupPlayers = z.infer<typeof SetupPlayers>;
export type SetupFile = z.infer<typeof SetupFile>;
