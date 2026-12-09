// Playtest logs, which Trayful writes one line at a time while people play.
import { z } from 'zod';
import { ComponentType } from './library.js';
import { TableFile } from './table.js';

/** Format of playtest logs, named on their first line. */
export const PLAYTEST_FORMAT = 'trayful-playtest/1';

const At = z.string().describe('When it happened, as an ISO 8601 time in UTC.');
const Player = z.string().describe('Id of the player.');
const PlayerName = z.string().describe('Name of the player, as people saw it at the time.');

const ComponentCopy = z
  .record(z.string(), ComponentType)
  .describe('The components by id, as they were defined at that moment.');

export const PlaytestStart = z
  .strictObject({
    kind: z.literal('start').describe('The first line of every log.'),
    format: z.literal(PLAYTEST_FORMAT).describe(`Log format version, \`${PLAYTEST_FORMAT}\`.`),
    at: At,
    project: z
      .strictObject({
        id: z.string().describe('Name of the project folder.'),
        name: z.string().describe('Name of the prototype, from the manifest.'),
        version: z.string().optional().describe('The `version` label from the manifest.'),
      })
      .describe('The prototype that was played.'),
    table: z.string().describe('Name of the table.'),
    by: Player.optional().describe('Who started the playtest.'),
    fingerprint: z
      .string()
      .describe(
        'SHA-256 of the project files (saved tables and playtests left out). Two logs with the same fingerprint were played with the same components.',
      ),
    git: z
      .strictObject({
        commit: z.string().describe('The commit the project files were at.'),
        changed: z.boolean().describe('Whether the project had changes not committed yet.'),
      })
      .optional()
      .describe('On a git-backed Trayful: where the repository stood.'),
    players: z
      .array(z.strictObject({ id: Player, name: PlayerName }))
      .describe('Who was at the table when it started.'),
    state: TableFile.describe('The table as it was when the playtest started.'),
    components: ComponentCopy,
  })
  .meta({ id: 'PlaytestStart', description: 'What was played, by whom, and with which version.' });

export const PlaytestChange = z
  .strictObject({
    kind: z.literal('change').describe('Something changed on the table.'),
    at: At,
    change: z
      .enum(['apply', 'undo', 'redo'])
      .describe('`apply` for a move, `undo` and `redo` when someone stepped back or forward.'),
    player: Player.optional().describe("Who made the change; left out for the table's own."),
    name: PlayerName.optional(),
    text: z.string().describe('What people watching saw, such as "drew 1 piece".'),
    command: z
      .looseObject({ type: z.string() })
      .optional()
      .describe(
        'With `apply`: the command exactly as Trayful applied it. Its shape is internal to Trayful and may change between releases.',
      ),
    state: TableFile.optional().describe(
      'With a whole-table replacement (command `replace`), such as starting over: the new table.',
    ),
  })
  .meta({ id: 'PlaytestChange', description: 'One change to the table, in the order made.' });

/** The longest note, in characters: a line or two, like a prompt's text answer. */
export const NOTE_LENGTH = 500;

export const PlaytestNote = z
  .strictObject({
    kind: z.literal('note').describe('Someone at the table wrote down what they noticed.'),
    at: At,
    player: Player.describe('Who wrote it.'),
    name: PlayerName,
    text: z.string().min(1).max(NOTE_LENGTH).describe('What they wrote.'),
    about: z
      .array(z.string())
      .optional()
      .describe('Ids of the pieces it is about: the ones they had selected.'),
    after: z
      .int()
      .describe('How many changes were made to the table before it, to place it among them.'),
  })
  .meta({ id: 'PlaytestNote', description: 'A note written during the playtest.' });

export const PlaytestQuestions = z
  .strictObject({
    kind: z
      .literal('questions')
      .describe('The players were asked the questions as the playtest ended.'),
    at: At,
    questions: z
      .array(
        z.strictObject({
          prompt: z.string().describe('The id of the prompt that asks it, which answers name.'),
          text: z.string(),
          answer: z.enum(['rating', 'text', 'choice']),
          options: z.array(z.string()).optional(),
        }),
      )
      .describe('Each question, as asked.'),
    to: z.array(z.strictObject({ id: Player, name: PlayerName })).describe('Who was asked.'),
    anonymous: z
      .boolean()
      .optional()
      .describe('`true` when answers are written without who gave them.'),
  })
  .meta({ id: 'PlaytestQuestions', description: 'The questions asked at the end.' });

export const PlaytestAnswer = z
  .strictObject({
    kind: z
      .literal('answer')
      .describe('A player answered a question. Comes after the end, as players answer.'),
    at: At,
    prompt: z.string().describe('The prompt id of the question, from the `questions` line.'),
    player: Player.optional().describe('Who answered; left out when answers are anonymous.'),
    name: PlayerName.optional(),
    answer: z
      .union([z.number(), z.string()])
      .describe('A rating from 1 to 5, the option chosen, or what they wrote.'),
  })
  .meta({ id: 'PlaytestAnswer', description: 'One answer to one question.' });

export const PlaytestPresence = z
  .strictObject({
    kind: z.enum(['joined', 'left']).describe('A player came to the table, or left it.'),
    at: At,
    player: Player,
    name: PlayerName,
  })
  .meta({ id: 'PlaytestPresence', description: 'A player joining or leaving.' });

export const PlaytestTurn = z
  .strictObject({
    kind: z.literal('turn').describe('Whose turn it is changed, or people stopped keeping turns.'),
    at: At,
    round: z
      .int()
      .positive()
      .optional()
      .describe('The round now. Left out when people stopped keeping turns.'),
    player: Player.optional().describe("Whose turn it is now; left out for everyone's turn."),
    name: PlayerName.optional(),
  })
  .meta({ id: 'PlaytestTurn', description: 'A new turn, as people at the table saw it.' });

export const PlaytestProjectChanged = z
  .strictObject({
    kind: z
      .literal('project-changed')
      .describe('The project files were edited during the playtest.'),
    at: At,
    fingerprint: z.string().describe('The new fingerprint of the project files.'),
    components: ComponentCopy.describe(
      'The components that changed or were added, as they are now.',
    ),
    removed: z.array(z.string()).optional().describe('Ids of components that were removed.'),
  })
  .meta({
    id: 'PlaytestProjectChanged',
    description: 'A new version of the components; later changes were played with it.',
  });

export const PlaytestResumed = z
  .strictObject({
    kind: z
      .literal('resumed')
      .describe('Trayful was stopped during the playtest and started again.'),
    at: At,
  })
  .meta({
    id: 'PlaytestResumed',
    description: 'A gap: nothing was recorded since the line before.',
  });

export const PlaytestEnd = z
  .strictObject({
    kind: z
      .literal('end')
      .describe('The playtest ended. Only answers to its questions come after it.'),
    at: At,
    by: Player.optional().describe('Who ended the playtest.'),
    changes: z.int().describe('How many changes were made to the table.'),
  })
  .meta({ id: 'PlaytestEnd', description: 'The playtest ended.' });

export const PlaytestLine = z
  .discriminatedUnion('kind', [
    PlaytestStart,
    PlaytestChange,
    PlaytestNote,
    PlaytestQuestions,
    PlaytestAnswer,
    PlaytestPresence,
    PlaytestTurn,
    PlaytestProjectChanged,
    PlaytestResumed,
    PlaytestEnd,
  ])
  .meta({
    id: 'Playtest',
    title: 'Trayful playtest log',
    description:
      'One line of a playtest log. Written by Trayful, one JSON object per line; not meant to be edited by hand.',
  });

export type PlaytestStart = z.infer<typeof PlaytestStart>;
export type PlaytestChange = z.infer<typeof PlaytestChange>;
export type PlaytestProjectChanged = z.infer<typeof PlaytestProjectChanged>;
export type PlaytestLine = z.infer<typeof PlaytestLine>;
