// Table state, which Trayful writes and reads back.
import { z } from 'zod';
import { TABLE_FORMAT, Vec2, Scalar, FaceSide, Slug, SurfaceColor } from './common.js';

// ---------------------------------------------------------------------------
// Table state (written by Trayful)
// ---------------------------------------------------------------------------

export const Mark = z
  .union([
    z.strictObject({ stamp: z.string().describe('Id of the stamp pressed here.') }),
    z.strictObject({ text: z.string().min(1).describe('The text written here.') }),
  ])
  .meta({ id: 'Mark', description: 'What is on one stamp or text spot: a stamp, or some text.' });

export const PieceObject = z
  .strictObject({
    kind: z.literal('piece').describe('Marks a single piece.'),
    id: z.string().describe('Stable component id from the inventory.'),
    type: z.string().describe('Id of the component in the library.'),
    data: z.record(z.string(), Scalar).optional().describe('Field values of this component.'),
    pos: Vec2.describe('Centre position on its surface, in millimetres.'),
    rot: z.number().describe('Rotation in degrees.'),
    face: FaceSide.describe('Which side is up.'),
    z: z.int().describe('Draw order; higher is on top.'),
    locked: z.boolean().optional().describe('Locked pieces ignore moves from the UI.'),
    surface: z
      .string()
      .optional()
      .describe(
        'Id of the surface it lies on, for a piece or stack directly on the table. Default: the Centre.',
      ),
    value: z
      .union([z.number(), z.string()])
      .optional()
      .describe('Current value of a counter or the face shown by a die.'),
    parent: z
      .string()
      .optional()
      .describe('Id of the stack holding this piece. Its `pos` is then unused.'),
    snap: z.string().optional().describe('Snap spot the piece sits in, as `pieceId/target/index`.'),
    hand: z
      .string()
      .optional()
      .describe(
        'Id of the player whose private hand holds this piece. Only that player sees it; its `pos` is then unused.',
      ),
    bag: z
      .string()
      .optional()
      .describe(
        'The bag holding this piece, as `pieceId/target`. Nobody sees it until it is drawn; its `pos` is then unused.',
      ),
    marks: z
      .record(z.string(), Mark)
      .optional()
      .describe(
        "Stamps and text on the piece's `stamp` and `text` spots, by spot as `target/index`. Whoever sees the piece sees its marks.",
      ),
  })
  .meta({ id: 'PieceObject', description: 'One component on the table.' });

export const StackObject = z
  .strictObject({
    kind: z.literal('stack').describe('Marks a stack.'),
    id: z
      .string()
      .describe(
        '`deck:<name>` for decks from the inventory, `pile:<component>` (or `pile:<component>:<colour>` for a kit) for the copies of a stackable component outside any deck, `stack:<n>` for stacks made on the table.',
      ),
    name: z.string().optional().describe('Deck name, when the stack came from one.'),
    pos: Vec2.describe('Centre position on its surface, in millimetres.'),
    rot: z.number().describe('Rotation in degrees.'),
    z: z.int().describe('Draw order; higher is on top.'),
    items: z.array(z.string()).describe('Piece ids from bottom to top.'),
    locked: z.boolean().optional().describe('Locked stacks ignore moves from the UI.'),
    surface: z
      .string()
      .optional()
      .describe(
        'Id of the surface it lies on, for a piece or stack directly on the table. Default: the Centre.',
      ),
    snap: z.string().optional().describe('Snap spot the stack sits in, as `pieceId/target/index`.'),
    layout: z
      .enum(['pile', 'fan', 'spread'])
      .optional()
      .describe(
        'How the pieces lie: `pile` (default) shows only the top, `fan` overlaps them in a row, `spread` lays them side by side.',
      ),
  })
  .meta({ id: 'StackObject', description: 'An ordered pile of pieces, such as a deck.' });

/** The id of the surface every table has, where pieces lie unless they are put elsewhere. */
export const CENTRE = 'centre';

export const Surface = z
  .strictObject({
    id: Slug.describe(`Surface id. \`${CENTRE}\` is the Centre, which every table has.`),
    name: z.string().min(1).describe('Name shown on its tile, such as `Red player`.'),
    seat: z.boolean().optional().describe('Whether a player can sit here.'),
    color: SurfaceColor.optional(),
    player: Slug.optional().describe('Id of the player sitting here, on a seat.'),
  })
  .meta({
    id: 'Surface',
    description:
      'A separate play space on the table, with its own positions. Everyone sees every surface.',
  });

export const TableSetup = z
  .strictObject({
    name: z.string().min(1).describe('Setup file name without `.yaml`, such as `2-player`.'),
    players: z
      .int()
      .positive()
      .optional()
      .describe('Number of players it was set up for, with a setup that takes a count.'),
  })
  .meta({ id: 'TableSetup', description: 'The setup a table was made from.' });

export const TableTurn = z
  .strictObject({
    round: z.int().positive().describe('The round, counting from 1.'),
    player: Slug.optional().describe(
      "Id of the player whose turn it is. Left out, it is everyone's turn, for a round people play at the same time.",
    ),
    order: z
      .array(Slug)
      .optional()
      .describe(
        'Who takes turns, in order, while nobody sits at a seat. Once anyone sits, turns go round the seats in their order instead.',
      ),
  })
  .meta({
    id: 'TableTurn',
    description:
      'Whose turn it is, and the round. Only a reminder: anyone can still move at any time.',
  });

export const TableFile = z
  .strictObject({
    format: z.literal(TABLE_FORMAT).describe(`File format version, \`${TABLE_FORMAT}\`.`),
    table: z.string().describe('Table name.'),
    seed: z.int().describe('Seed the table was created with.'),
    rng: z.int().describe('Current random generator state, so shuffles and rolls replay exactly.'),
    setup: z
      .union([TableSetup, z.literal(false)])
      .optional()
      .describe(
        "The setup the table was made from, so **Start over** sets it up the same way, or `false` when it was laid out in rows instead of the project's setup. Missing: start over from the manifest's `setup`.",
      ),
    surfaces: z
      .array(Surface)
      .optional()
      .describe(
        `Surfaces in the order their tiles show. The Centre (\`${CENTRE}\`) comes first and is there even when not listed; list it only to rename it.`,
      ),
    turn: TableTurn.optional().describe(
      'Whose turn it is, once someone started keeping turns at the table. Missing: nobody keeps turns.',
    ),
    objects: z
      .array(z.union([PieceObject, StackObject]))
      .describe('Every piece and stack, sorted by id.'),
  })
  .meta({
    id: 'Table',
    title: 'Trayful table state',
    description: 'A saved table. Written by Trayful; not meant to be edited by hand.',
  });

export type Mark = z.infer<typeof Mark>;
export type Surface = z.infer<typeof Surface>;
export type TableSetup = z.infer<typeof TableSetup>;
export type TableTurn = z.infer<typeof TableTurn>;
export type PieceObject = z.infer<typeof PieceObject>;
export type StackObject = z.infer<typeof StackObject>;
export type TableFile = z.infer<typeof TableFile>;
