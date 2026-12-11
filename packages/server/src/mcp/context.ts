// What the MCP tools share: the active table, running commands as the agent, and reply helpers.
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  applyCommand,
  onTable,
  setupSummaries,
  summarize,
  surfacesOf,
  type Catalog,
  type Command,
  type TableEngine,
  type TableState,
} from '@trayful/core';
import { rangeText, type ResolvedProject } from '@trayful/formats';
import { z } from 'zod';
import { errorText } from '../play/errors.js';
import type { Player } from '../play/players.js';
import type { TableSession } from '../play/session.js';
import type { Workspace } from '../projects/workspace.js';

/** The workspace, and the active table at the moment a tool runs. */
export interface ToolContext {
  workspace: Workspace;
  session: () => TableSession;
  engine: () => TableEngine;
  types: () => Catalog;
  /**
   * The player this agent plays as, once it joined with join_table. Each MCP session
   * joins on its own, so two agents at one table are two players.
   */
  joined: () => Player | undefined;
  /** Plays as this player from now on. */
  join: (player: Player) => void;
  /** The id of the player this agent plays as. Throws until it joined. */
  me: () => string;
  /**
   * Makes the agent's commands as one change, all or nothing, and answers once people
   * watching have seen it play out.
   */
  play: (activity: string, commands: Command[]) => Promise<CallToolResult>;
  /** The objects that changed between two states, as a tool's JSON reply. */
  changes: (before: TableState, after: TableState) => string;
  /** Folders on this computer the agent may copy images from; none for an agent elsewhere. */
  files: readonly string[];
}

export function toolContext(workspace: Workspace, files: readonly string[] = []): ToolContext {
  const session = () => workspace.active;
  const engine = () => workspace.active.engine;
  const types = () => workspace.active.project.types;
  let player: Player | undefined;
  const joined = () => player && (workspace.players.get(player.id) ?? player);
  const join = (who: Player) => {
    player = who;
  };
  const me = () => {
    if (!player) throw new NotJoinedError();
    return player.id;
  };

  const changes = (before: TableState, after: TableState): string => {
    const changed = Object.values(after.objects)
      .filter(
        (o) =>
          before.objects[o.id] !== o &&
          (onTable(o) || (o.kind === 'piece' && o.hand !== undefined && o.hand === player?.id)),
      )
      .map((o) => summarize(after, types(), o));
    const removed = Object.keys(before.objects).filter((id) => !after.objects[id]);
    return JSON.stringify({
      changed,
      ...(removed.length ? { removed } : {}),
      ...(before.surfaces === after.surfaces ? {} : { surfaces: surfacesOf(after) }),
      ...(before.turn === after.turn ? {} : { turn: after.turn ?? null }),
    });
  };

  const play = async (activity: string, commands: Command[]): Promise<CallToolResult> => {
    const before = engine().state;
    let by: string;
    try {
      by = me();
      // Try every command first, so a tool call changes all or nothing. Only a throw
      // matters here; the resulting state is thrown away.
      let state = before;
      for (const command of commands) state = applyCommand(state, command, types());
      for (const command of commands) session().checkReach(command, by);
    } catch (err) {
      return failure(err);
    }
    session().as(
      by,
      activity,
      () => {
        for (const command of commands) engine().dispatch(command, by);
      },
      commands,
    );
    const result = text(changes(before, engine().state));
    await session().pace.playedOut();
    return result;
  };

  return { workspace, session, engine, types, joined, join, me, play, changes, files };
}

/** Thrown by a tool that acts at the table before the agent joined it. */
class NotJoinedError extends Error {
  constructor() {
    super(
      'Join the table first with join_table, giving the name people will see you by, such as your own.',
    );
  }
}

export function text(value: string): CallToolResult {
  return { content: [{ type: 'text', text: value }] };
}

export function failure(err: unknown): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: errorText(err) }],
  };
}

/** `n` with the word for one or for many, such as "1 card" or "3 dice". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Input schemas several tools share --------------------------------------------

export const Pos = z
  .tuple([z.number(), z.number()])
  .describe('A table position `[x, y]` in millimetres; y grows downwards.');
export const Ids = z
  .array(z.string())
  .min(1)
  .describe('Object ids, from describe_table or query_objects.');
export const Face = z.enum(['up', 'down']);
export const Target = z
  .union([
    Pos,
    z
      .string()
      .describe(
        "A drop area from describe_table: `board/target/index` for one spot, or `board/target` for its free spots in order (or its free area); `hand:<player>` for a player's private hand; or `surface:<id>` for free room on a surface.",
      ),
  ])
  .describe(
    'A position `[x, y]` in mm, a drop area such as `main-board/market/2`, a hand such as `hand:ann`, or a surface such as `surface:red`.',
  );
export const OnSurface = z
  .string()
  .optional()
  .describe('With a position: the surface it is on, from describe_table. Default: the Centre.');
export const tableName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .describe('Table name: lowercase letters, digits and dashes, such as `playtest-2`.');
export const projectParam = z
  .string()
  .optional()
  .describe('Project id from list_projects. Default: the project of the active table.');
export const playersParam = z
  .int()
  .min(1)
  .optional()
  .describe(
    'Players to set up for, with a setup that takes a count, such as `3`. Default: as many as the table was set up for, or the least the setup is for.',
  );

/** The setups to name in a tool's description, with the players each is for, in brackets. */
export function setupList(project: ResolvedProject): string {
  const names = setupSummaries(project).map(({ id, players }) =>
    players ? `${id} for ${rangeText(players)} players` : id,
  );
  return names.length ? ` (${names.join(', ')})` : '';
}
