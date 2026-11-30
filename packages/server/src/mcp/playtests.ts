import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PlaytestLine } from '@trayful/formats';
import { z } from 'zod';
import { AGENT_PLAYER } from '../play/players.js';
import { PlaytestError, playtestFiles, readPlaytest, summarize } from '../play/playtestFiles.js';
import { count, failure, projectParam, text, type ToolContext } from './context.js';

/** Tools for recording playtests and reading their logs. */
export function registerPlaytestTools(server: McpServer, ctx: ToolContext): void {
  registerRecording(server, ctx);
  registerReading(server, ctx);
}

/** Starting and ending a playtest at the active table. */
function registerRecording(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'start_playtest',
    {
      title: 'Start a playtest',
      description:
        "Start recording a playtest at the active table: every change, who comes and goes, and which version of the components is played, written to the project's playtests/ folder until end_playtest.",
    },
    async () => {
      try {
        const playtest = await workspace.startPlaytest(session(), AGENT_PLAYER);
        return text(
          `Recording playtest "${playtest.id}" at table "${session().tableName}". End it with end_playtest.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'end_playtest',
    {
      title: 'End a playtest',
      description: 'End the playtest recording at the active table, and keep its log.',
    },
    async () => {
      try {
        const ended = await session().playtests.end(AGENT_PLAYER);
        return text(
          `Ended playtest "${ended.id}" after ${count(ended.changes, 'change')}. Read it with read_playtest.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Listing and reading playtest logs. */
function registerReading(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'list_playtests',
    {
      title: 'List playtests',
      description:
        'Every recorded playtest of a project, oldest first: when, which table, who played, how many changes, and which version of the components (version label, fingerprint, git commit).',
      inputSchema: { project: projectParam },
      annotations: { readOnlyHint: true },
    },
    async ({ project }) => {
      try {
        const dir = workspace.project(project ?? session().projectId).dir;
        const playtests = [];
        const unreadable = [];
        for (const log of await playtestFiles(dir)) {
          try {
            playtests.push(summarize(log.id, await readPlaytest(log.file)));
          } catch {
            unreadable.push(log.id);
          }
        }
        return text(JSON.stringify({ playtests, ...(unreadable.length ? { unreadable } : {}) }));
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'read_playtest',
    {
      title: 'Read a playtest',
      description:
        'One playtest: its summary and what happened, in order. Changes are the words people watching saw, never hidden cards. Leave out moves to see only who came and went and when the components changed.',
      inputSchema: {
        project: projectParam,
        id: z.string().describe('Playtest id from list_playtests, such as `2026-11-29-table-1-1`.'),
        moves: z.boolean().optional().describe('Include every change to the table. Default false.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ project, id, moves }) => {
      try {
        const dir = workspace.project(project ?? session().projectId).dir;
        const log = (await playtestFiles(dir)).find((f) => f.id === id);
        if (!log) throw new PlaytestError(`There is no playtest "${id}"; see list_playtests.`);
        const lines = await readPlaytest(log.file);
        const timeline = lines.flatMap((line) => timelineEntry(line, moves ?? false));
        return text(JSON.stringify({ ...summarize(id, lines), timeline }));
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** A log line as the timeline shows it: when, and what happened in words. */
function timelineEntry(line: PlaytestLine, moves: boolean): { at: string; text: string }[] {
  switch (line.kind) {
    case 'change':
      return moves ? [{ at: line.at, text: `${line.name ?? 'Trayful'} ${line.text}` }] : [];
    case 'joined':
    case 'left':
      return [{ at: line.at, text: `${line.name} ${line.kind}` }];
    case 'project-changed':
      return [{ at: line.at, text: projectChangeText(line.components, line.removed) }];
    case 'resumed':
      return [{ at: line.at, text: 'Trayful started again after a gap' }];
    case 'end':
      return [{ at: line.at, text: 'the playtest ended' }];
    default:
      return [];
  }
}

function projectChangeText(components: Record<string, unknown>, removed: string[] = []): string {
  const changed = Object.keys(components);
  const parts = [
    ...(changed.length ? [`changed ${changed.join(', ')}`] : []),
    ...(removed.length ? [`removed ${removed.join(', ')}`] : []),
  ];
  return `the components changed${parts.length ? `: ${parts.join('; ')}` : ''}`;
}
