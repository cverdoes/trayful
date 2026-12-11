import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { NOTE_LENGTH } from '@trayful/formats';
import { z } from 'zod';
import { listPlaytests, readPlaytestLog } from '../play/playtestReading.js';
import { count, failure, projectParam, text, type ToolContext } from './context.js';

/** Tools for recording playtests, noting things during them, and reading their logs. */
export function registerPlaytestTools(server: McpServer, ctx: ToolContext): void {
  registerRecording(server, ctx);
  registerNotes(server, ctx);
  registerReading(server, ctx);
}

/** Starting and ending a playtest at the active table. */
function registerRecording(server: McpServer, ctx: ToolContext): void {
  const { workspace, session, me } = ctx;
  server.registerTool(
    'start_playtest',
    {
      title: 'Start a playtest',
      description:
        "Start recording a playtest at the active table: every change, who comes and goes, and which version of the components is played, written to the project's playtests/ folder until end_playtest. Turns are kept only while a playtest records: `turns` starts them at once, at the first seat.",
      inputSchema: {
        turns: z
          .boolean()
          .optional()
          .describe('Start keeping turns too, as set_turn with no player does.'),
      },
    },
    async ({ turns }) => {
      try {
        const by = me();
        const playtest = await workspace.startPlaytest(session(), by);
        if (turns) session().act(by, { type: 'setTurn' });
        return text(
          `Recording playtest "${playtest.id}" at table "${session().tableName}"${turns ? ', keeping turns' : ''}. End it with end_playtest.`,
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
      description:
        'End the playtest recording at the active table, and keep its log. Turns stop with it, so the table is freeform again.',
    },
    async () => {
      try {
        const ended = await session().playtests.end(me());
        return text(
          `Ended playtest "${ended.id}" after ${count(ended.changes, 'change')}. Read it with read_playtest.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Notes for the playtest running at the active table. */
function registerNotes(server: McpServer, { session, me }: ToolContext): void {
  server.registerTool(
    'add_note',
    {
      title: 'Add a playtest note',
      description: `Write down something you noticed, for the playtest running at the active table: a rule that was unclear, a turn that dragged, a card nobody wanted. It goes into the playtest's log for the designer, after the latest change. Name pieces in \`about\` when it is about them. At most ${NOTE_LENGTH} characters.`,
      inputSchema: {
        text: z.string().describe('The note, a line or two.'),
        about: z.array(z.string()).optional().describe('Ids of the pieces it is about.'),
      },
    },
    ({ text: note, about }) => {
      let by: string;
      try {
        by = me();
      } catch (err) {
        return failure(err);
      }
      const reply = session().handle({ type: 'note', text: note, about }, by);
      if (reply?.type === 'error') return failure(reply.message);
      return text('Noted in the playtest log.');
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
        return text(JSON.stringify(await listPlaytests(dir)));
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
        "One playtest: its summary and what happened, in order. Changes are the words people watching saw, never hidden cards. Leave out moves to see only the notes, who came and went, and when the components changed. `questions` holds the questions asked at the end and the players' answers, which can come in after it ended.",
      inputSchema: {
        project: projectParam,
        id: z.string().describe('Playtest id from list_playtests, such as `2026-11-29-table-1-1`.'),
        moves: z.boolean().optional().describe('Include every change to the table. Default false.'),
        at: z
          .int()
          .min(0)
          .optional()
          .describe(
            'Instead of the log, the table right after this step of a finished playtest: 0 as it started, then one step per change (`step` in the timeline with moves). Shows every hand and bag.',
          ),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ project, id, moves, at }) => {
      try {
        const dir = workspace.project(project ?? session().projectId).dir;
        if (at !== undefined)
          return text(JSON.stringify(await workspace.replays.frame(dir, id, at)));
        return text(JSON.stringify(await readPlaytestLog(dir, id, { moves: moves ?? false })));
      } catch (err) {
        return failure(err);
      }
    },
  );
}
