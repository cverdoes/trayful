import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

/** Where the worked examples the starters follow are, for clients that read skills. */
const RECIPES = 'skill://trayful/recipes.md';

/** What a starter's arguments come in as: words, some left out. */
type Args = Record<string, string | undefined>;

/** A ready-made ask: its arguments, and the ask with its steps once they are filled in. */
interface Starter {
  name: string;
  title: string;
  description: string;
  /** Each argument's description; a name ending in `?` may be left out. */
  args: Record<string, string>;
  /** The worked example in the recipes it follows. */
  recipe: string;
  ask: (args: Args) => string;
  steps: (args: Args) => string[];
}

const STARTERS: readonly Starter[] = [
  {
    name: 'deck-from-image',
    title: 'Deck from a sheet of cards',
    description: 'Cut an image of cards laid out in rows and columns into a deck.',
    args: {
      image: 'The image file, such as `art/creatures.png`, or its name in the project.',
      rows: 'How many rows of cards the sheet has.',
      cols: 'How many columns of cards the sheet has.',
      'size?': 'Card size in millimetres, such as `63 x 88` (poker size if left out).',
    },
    recipe: 'A deck from a tiled image',
    ask: (a) =>
      `Make a deck from ${a.image}, a sheet of ${a.cols} × ${a.rows} cards${a.size ? ` of ${a.size} mm` : ''}.`,
    steps: (a) => [
      `Get the image into the project as a named image with rows: ${a.rows} and cols: ${a.cols}: copy it into the project's assets/ and list it in assets.yaml, or add_asset with base64, name, rows and cols. Run validate_project.`,
      `upsert_type a stackable, flippable card of ${a.size ?? '63 x 88'} mm whose face shows one tile per card: image: { asset: <name>, tile: instance }. Ask what the cards are called if it is not clear.`,
      'set_inventory with one deck: an item per tile, numbered from 0 left to right and then down, leaving out blank tiles.',
      'render_component with data: { tile: 5 } (or another middle tile) and look: if the cards are cut off centre, the sheet has margins; say so rather than guessing.',
    ],
  },
  {
    name: 'deck-from-csv',
    title: 'Deck from a spreadsheet',
    description:
      'Load cards from a CSV file, a row per card, and design a face that shows its columns.',
    args: {
      file: 'The CSV file, such as `data/events.csv`.',
      'deck?': 'What to call the deck, such as `events`.',
    },
    recipe: 'A deck from a spreadsheet',
    ask: (a) => `Load the cards in ${a.file} as a deck${a.deck ? ` called ${a.deck}` : ''}.`,
    steps: (a) => [
      `Read ${a.file}: its header row names the fields, and a copies column gives how many of each. If it is not in the project yet, add_asset it with its path and the CSV as text.`,
      'upsert_type a stackable, flippable card with a label for each column worth showing (the title large, the text smaller and wrapped to the card).',
      `set_inventory with [{ deck: ${a.deck ?? '<name>'}, from: ${a.file} }].`,
      'render_component with the row that has the longest title and text, and fix the face if anything overflows.',
    ],
  },
  {
    name: 'score-track',
    title: 'Score track',
    description:
      'A track of numbered spaces that several markers can share, with a marker per player.',
    args: {
      spaces: 'The numbers it runs over, such as `0 to 20`.',
      'players?': 'How many markers, or their colours, such as `red, blue, green`.',
      'shape?': 'A straight row (the default), or round the edge of a board.',
    },
    recipe: 'A score track',
    ask: (a) =>
      `Create a score track for ${a.spaces}${a.players ? `, with markers for ${a.players}` : ''}${a.shape ? `, laid out ${a.shape}` : ''}.`,
    steps: () => [
      'add_asset an SVG of the track with the spaces and their numbers, in a viewBox in millimetres, and name it.',
      'upsert_type the markers first, with their colour as a field, since the track names them in accepts.',
      'upsert_type the track with one drop area in mode: group and a spot per space (grid for a straight row, points for one that bends), accepting the markers.',
      'set_inventory for the track and the markers, then render_component the track to check the numbers sit in the spaces.',
      'Offer to add them to the setup with every marker on the first space.',
    ],
  },
  {
    name: 'board',
    title: 'Board with drop areas',
    description: 'A board with places for cards and pieces: rows of slots, free areas and tracks.',
    args: {
      size: 'Its size in millimetres, such as `600 x 400`.',
      areas: 'What goes on it, such as `a market of five card slots and a supply area`.',
      'image?': 'An image for it, if there is one already.',
    },
    recipe: 'A board with drop areas',
    ask: (a) => `Add a board of ${a.size} mm with ${a.areas}.`,
    steps: (a) => [
      a.image
        ? `Use ${a.image} as its face; add it as a named image first if the project does not have it.`
        : 'Draw its face as an SVG in millimetres with the areas marked, and add_asset it as a named image.',
      'upsert_type the board with a container entry per area: grid for slots (origin is the centre of the first, cell the distance between centres), area for free space, points for a track. Give an area accepts when only some pieces belong there.',
      'set_inventory for the board, and place it in the setup with lock: true so it is not dragged by accident.',
      'render_component it and check the spots line up with the picture.',
    ],
  },
  {
    name: 'play-a-turn',
    title: 'Play a turn',
    description: "Take a turn at the open table as a player, by the game's rules.",
    args: { 'rules?': 'Where the rules are, such as `rules.md`, or the rules themselves.' },
    recipe: 'Playing a round',
    ask: () => 'Take your turn at the open Trayful table.',
    steps: (a) => [
      a.rules
        ? `Read the rules first: ${a.rules}.`
        : 'Ask me where the rules are, or what game this is, if you do not know them yet.',
      'Call describe_table to see the pieces, your hand (hand:claude) and the other players, and get_history to see what happened since your last turn.',
      "Decide your move by the rules and make it with the play tools (draw, move, deal, roll, flip and so on). Never move another player's pieces unless the rules say to.",
      'Say in one or two sentences what you did and why, and whose turn it is now.',
    ],
  },
];

/** The ask with its steps, as the one message a starter gives. */
function starterText(starter: Starter, args: Args): string {
  return [
    starter.ask(args),
    `Follow "${starter.recipe}" in ${RECIPES} (the trayful skill's recipes), adjusting sizes, names and counts to the game.`,
    '',
    ...starter.steps(args).map((step, i) => `${i + 1}. ${step}`),
  ].join('\n');
}

/**
 * MCP prompts for the common design asks, so someone who drives Trayful from another
 * project gets the steps without knowing its words: a deck from a sheet of cards or a
 * spreadsheet, a score track, a board with drop areas, and a turn at the table.
 */
export function registerDesignStarters(server: McpServer): void {
  for (const starter of STARTERS) {
    const argsSchema = Object.fromEntries(
      Object.entries(starter.args).map(([key, about]): [string, z.ZodType<string | undefined>] =>
        key.endsWith('?')
          ? [key.slice(0, -1), z.string().optional().describe(about)]
          : [key, z.string().describe(about)],
      ),
    );
    server.registerPrompt(
      starter.name,
      { title: starter.title, description: starter.description, argsSchema },
      (args: Args) => ({
        messages: [{ role: 'user', content: { type: 'text', text: starterText(starter, args) } }],
      }),
    );
  }
}
