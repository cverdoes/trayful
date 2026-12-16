// Building blocks shared by every file kind, and the built-in primitives.
import { z } from 'zod';

/** Format of the files an author writes: the manifest, libraries, assets, inventory and setups. */
export const FORMAT_VERSION = 'trayful/2';
/** The first format, which Trayful still reads and can migrate with `trayful migrate`. */
export const LEGACY_FORMAT = 'trayful/1';
/** Format of saved table files, which did not change with the project format. */
export const TABLE_FORMAT = 'trayful/1';

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export const Slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, digits and dashes, e.g. "action-card".');

/** A field name, usable as `{{name}}` in faces and as a CSV column. */
export const FieldName = z
  .string()
  .regex(
    /^[a-zA-Z_]\w*$/,
    'Start with a letter or "_", then use letters, digits and "_", e.g. "cost" or "art_2".',
  );

export const Vec2 = z
  .tuple([z.number(), z.number()])
  .meta({ id: 'Vec2', description: 'An `[x, y]` pair in millimetres.' });

export const Size = z
  .union([z.number().positive(), z.tuple([z.number().positive(), z.number().positive()])])
  .meta({
    id: 'Size',
    description:
      'A size in millimetres: one number for square or round pieces, or `[width, height]`.',
  });

export const Color = z.string().min(1).meta({
  id: 'Color',
  description:
    'A CSS colour (`"#d94b3d"`, `"white"`, `"transparent"`), a colour name from the assets file, or a `{{field}}` template that resolves to one.',
});

/**
 * A file inside the project folder, relative to it: never absolute, and no `..` step
 * out of it. The loader checks again, also through symbolic links. A check rather than
 * a pattern, so the format reference states the rule in words, not as a regex.
 */
export const ProjectPath = z
  .string()
  .min(1)
  .refine((file) => !/^[\\/]|^[A-Za-z]:|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(file), {
    error:
      'Give a path inside the project folder, such as "data/cards.csv": not absolute, and no "..".',
  });

/** The start every Google Sheets link has. */
export const SHEET_LINK_START = 'https://docs.google.com/spreadsheets/d/';

/** A link to a Google Sheets document, such as the one its Share button copies. */
export const SheetLink = z.string().refine((link) => link.startsWith(SHEET_LINK_START), {
  error: `Give a Google Sheets link, starting with "${SHEET_LINK_START}".`,
});

/** A string that may contain `{{field}}` placeholders, filled from each component's data. */
export const Template = z.string().meta({
  id: 'Template',
  description:
    "Text that may contain `{{field}}` placeholders, filled in from each component's data.",
});

// ---------------------------------------------------------------------------
// Representations
// ---------------------------------------------------------------------------

/** What a component is on the table. Its behaviours (flipping, stacking...) are separate properties. */
export const REPRESENTATIONS = ['piece', 'zone', 'die', 'counter', 'stamp'] as const;
export type Representation = (typeof REPRESENTATIONS)[number];

/** What each representation is for, shown in the editor and the reference. */
export const REPRESENTATION_INFO: Record<Representation, { summary: string; valued: boolean }> = {
  piece: {
    summary: 'Anything you pick up and move: cards, tiles, tokens, meeples, boards.',
    valued: false,
  },
  zone: { summary: 'A marked area of the table, drawn as a dashed outline.', valued: false },
  die: { summary: 'Shows one of its values; rolls to a random one.', valued: true },
  counter: { summary: 'Shows one of its values; steps up and down.', valued: true },
  stamp: {
    summary: 'A mark pressed onto a stamp spot of a sheet, as often as you like; it never moves.',
    valued: false,
  },
};

/** The shapes a component or a shape layer is drawn as. */
export const SHAPES = ['rect', 'circle', 'hex', 'triangle', 'meeple', 'cube'] as const;

/**
 * Every name a file may give a shape: the shapes, then older names that still load.
 * `ellipse` and `disc` both draw a `circle`, which fills its box and so is an oval
 * when the box is not square.
 */
export const SHAPE_NAMES = [...SHAPES, 'ellipse', 'disc'] as const;

export type Shape = (typeof SHAPES)[number];
export type ShapeName = (typeof SHAPE_NAMES)[number];

/** The shape a name in a file draws: older names give the shape they became. */
export function drawnShape(name: ShapeName): Shape {
  return name === 'ellipse' || name === 'disc' ? 'circle' : name;
}

/**
 * Whether a shape layer of this shape can be drawn from a radius `r` around its anchor.
 * An `ellipse` never could, so it still ignores `r` and fills its box.
 */
export const takesRadius = (shape: ShapeName) =>
  ['circle', 'disc', 'hex', 'triangle'].includes(shape);

/** Whether a shape layer of this shape can have rounded corners. */
export const takesCorner = (shape: ShapeName) => shape === 'rect' || shape === 'cube';

/**
 * The radius a shape layer is drawn with: its `r` for shapes drawn around their anchor,
 * none for the others, which ignore `r` and fill their `size` box.
 */
export function shapeRadius(layer: { shape: ShapeName; r?: number }): number | undefined {
  return takesRadius(layer.shape) ? layer.r : undefined;
}

/** One field value in an inventory or on a piece. */
export const Scalar = z.union([z.string(), z.number(), z.boolean()]);

/** Which side of a piece is up. */
export const FaceSide = z.enum(['up', 'down']);

export type Vec2 = z.infer<typeof Vec2>;
export type Size = z.infer<typeof Size>;
export type FaceSide = z.infer<typeof FaceSide>;
export type Scalar = z.infer<typeof Scalar>;

/** A surface's colour, for its tile frame and chip. */
export const SurfaceColor = z
  .string()
  .min(1)
  .max(40)
  .describe(
    "Colour of its tile frame and chip: a name from the assets file's colours, such as `red`, or a CSS colour such as `#c5523a`.",
  );
