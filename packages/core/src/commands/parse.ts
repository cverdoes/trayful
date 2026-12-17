// Commands arrive as JSON from browsers, engines and playtest logs. They are read here,
// once, into a `Command`, so the code that carries one out can trust its shape and
// only has to check what it means for the table.
import { z } from 'zod';
import { FaceSide, flattenIssues, formatPath, Vec2 } from '@trayful/formats/browser';
import type { Command, CommandOf, CommandType } from './command.js';
import { CommandError } from './transaction.js';

const Ids = z.array(z.string());
const Target = z.union([Vec2, z.string()]);
const Face = FaceSide.optional();
const SURFACE_FIELDS = {
  id: z.string(),
  name: z.string().optional(),
  seat: z.boolean().optional(),
  color: z.string().optional(),
  after: z.string().optional(),
};

/**
 * The fields of each command type, as a schema per field. The type is checked against
 * `Command` both ways: a command type or field missing here, or one here that a
 * command does not have, fails to compile, so the two cannot drift apart.
 */
type Fields<T extends CommandType> = { [K in keyof CommandOf<T>]-?: z.ZodType<CommandOf<T>[K]> };

const FIELDS = {
  move: {
    ids: Ids,
    by: Vec2.optional(),
    to: Target.optional(),
    into: z.string().optional(),
    face: Face,
    surface: z.string().optional(),
  },
  arrange: { ids: Ids, at: z.array(Vec2) },
  flip: { ids: Ids },
  rotate: { ids: Ids, steps: z.number().optional(), degrees: z.number().optional() },
  stack: { ids: Ids, onto: z.string() },
  draw: {
    from: z.string(),
    count: z.number().optional(),
    bottom: z.boolean().optional(),
    to: Target,
    face: Face,
    surface: z.string().optional(),
  },
  deal: {
    from: z.string(),
    to: z.union([Target, z.array(Target)]),
    count: z.number().optional(),
    face: Face,
    surface: z.string().optional(),
  },
  take: { id: z.string(), to: Target, face: Face, surface: z.string().optional() },
  layout: { id: z.string(), layout: z.enum(['pile', 'fan', 'spread']) },
  shuffle: { id: z.string() },
  order: { id: z.string(), items: Ids },
  roll: { id: z.string() },
  setValue: { id: z.string(), value: z.union([z.number(), z.string()]) },
  lock: { ids: Ids, locked: z.boolean() },
  mark: { at: z.string(), stamp: z.string().optional(), text: z.string().optional() },
  erase: { at: z.string() },
  addSurface: SURFACE_FIELDS,
  editSurface: SURFACE_FIELDS,
  removeSurface: { id: z.string(), to: z.string().optional() },
  sit: { surface: z.string(), player: z.string().optional() },
  endTurn: {},
  setTurn: {
    player: z.string().optional(),
    everyone: z.boolean().optional(),
    round: z.number().optional(),
    order: Ids.optional(),
  },
  stopTurns: {},
} satisfies { [T in CommandType]: Fields<T> };

/** One command type's schema: its `type` and its fields. Unknown fields are dropped. */
function commandSchema<T extends CommandType>(type: T) {
  return z.object({ type: z.literal(type), ...FIELDS[type] });
}

const CommandSchema = z.discriminatedUnion('type', [
  commandSchema('move'),
  commandSchema('arrange'),
  commandSchema('flip'),
  commandSchema('rotate'),
  commandSchema('stack'),
  commandSchema('draw'),
  commandSchema('deal'),
  commandSchema('take'),
  commandSchema('layout'),
  commandSchema('shuffle'),
  commandSchema('order'),
  commandSchema('roll'),
  commandSchema('setValue'),
  commandSchema('lock'),
  commandSchema('mark'),
  commandSchema('erase'),
  commandSchema('addSurface'),
  commandSchema('editSurface'),
  commandSchema('removeSurface'),
  commandSchema('sit'),
  commandSchema('endTurn'),
  commandSchema('setTurn'),
  commandSchema('stopTurns'),
]);

/** Whether a value names a command type. */
export function isCommandType(value: unknown): value is CommandType {
  return typeof value === 'string' && Object.hasOwn(FIELDS, value);
}

/**
 * Reads a command sent as JSON, or throws a `CommandError` that says what is wrong
 * with it. Fields a command does not have are dropped.
 */
export function parseCommand(value: unknown): Command {
  const type = typeOf(value);
  if (!isCommandType(type)) {
    throw new CommandError(
      typeof type === 'string'
        ? `Unknown command "${type}".`
        : 'A command is a JSON object with a "type".',
    );
  }
  // Every command type is in the schema's list: one left out fails to compile here.
  const listed: z.output<typeof CommandSchema>['type'] = type;
  const result = CommandSchema.safeParse(value);
  if (result.success) return result.data;
  const problems = flattenIssues(result.error.issues).map(({ path, message }) =>
    // Each message is a sentence; they are joined into one.
    path.length ? `${formatPath(path)}: ${withoutStop(message)}` : withoutStop(message),
  );
  throw new CommandError(`The "${listed}" command is not right: ${problems.join('; ')}.`);
}

function typeOf(value: unknown): unknown {
  return value !== null && typeof value === 'object' && 'type' in value ? value.type : undefined;
}

function withoutStop(message: string): string {
  return message.endsWith('.') ? message.slice(0, -1) : message;
}
