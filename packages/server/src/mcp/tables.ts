import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describeTable } from '@trayful/core';
import { z } from 'zod';
import { saveSetup } from '../projects/savedSetups.js';
import {
  count,
  failure,
  playersParam,
  projectParam,
  tableName,
  text,
  type ToolContext,
} from './context.js';

/** Tools for projects and their saved tables. */
export function registerTableTools(server: McpServer, ctx: ToolContext): void {
  registerProjectList(server, ctx);
  registerTableFiles(server, ctx);
  registerSaveSetup(server, ctx);
  registerProjectTools(server, ctx);
}

/** Listing projects and switching tables. */
function registerProjectList(server: McpServer, ctx: ToolContext): void {
  const { workspace, session, engine, types, joined } = ctx;
  server.registerTool(
    'list_projects',
    {
      title: 'List projects and tables',
      description:
        'Every project in the workspace with its tables, any problems in its files, and which table is active.',
      annotations: { readOnlyHint: true },
    },
    async () =>
      text(
        JSON.stringify({
          active: { project: session().projectId, table: session().tableName },
          projects: await Promise.all(
            workspace.projects().map(async (entry) => ({
              id: entry.id,
              name: entry.project?.manifest.name ?? entry.id,
              tables: entry.project ? await workspace.tables(entry.id) : [],
              ...(entry.problems.length ? { problems: entry.problems } : {}),
            })),
          ),
        }),
      ),
  );

  server.registerTool(
    'open_table',
    {
      title: 'Open a table',
      description:
        'Make a table the active one that play tools act on. A table that does not exist yet is created from the project files and its default setup.',
      inputSchema: {
        project: projectParam,
        table: tableName,
        setup: z
          .union([z.string(), z.literal(false)])
          .optional()
          .describe('For a new table: the setup to start from, or false for none.'),
        players: playersParam,
        seed: z.int().optional().describe('For a new table: seed for repeatable shuffles.'),
      },
    },
    async ({ project, table, ...options }) => {
      try {
        const projectId = project ?? session().projectId;
        const existed = (await workspace.tables(projectId)).includes(table);
        workspace.active = await workspace.table(projectId, table, options);
        const intro = `${existed ? 'Opened' : 'Created'} table "${table}" of ${projectId}.`;
        return text(
          `${intro}\n\n${describeTable(engine().state, types(), { viewer: joined()?.id })}`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Copying, renaming and deleting saved tables. */
function registerTableFiles(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'duplicate_table',
    {
      title: 'Duplicate a table',
      description:
        'Copy a table under a new name, to branch a game or keep a position. Does not change the active table.',
      inputSchema: {
        project: projectParam,
        from: tableName.optional().describe('Table to copy. Default: the active table.'),
        to: tableName,
      },
    },
    async ({ project, from, to }) => {
      try {
        const projectId = project ?? session().projectId;
        await workspace.duplicateTable(projectId, from ?? session().tableName, to);
        return text(`Copied to table "${to}". Open it with open_table.`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'rename_table',
    {
      title: 'Rename a table',
      description:
        'Give a table a new name. Its invite link and the guests let into it move with it, and everyone at it follows it in their browser. Not while a playtest is recorded there.',
      inputSchema: {
        project: projectParam,
        from: tableName.optional().describe('Table to rename. Default: the active table.'),
        to: tableName,
      },
    },
    async ({ project, from, to }) => {
      try {
        const projectId = project ?? session().projectId;
        const renamed = from ?? session().tableName;
        await workspace.renameTable(projectId, renamed, to);
        return text(`Renamed table "${renamed}" to "${to}".`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'delete_table',
    {
      title: 'Delete a table',
      description: 'Delete a saved table for good. The active table cannot be deleted.',
      inputSchema: { project: projectParam, table: tableName },
      annotations: { destructiveHint: true },
    },
    async ({ project, table }) => {
      try {
        await workspace.deleteTable(project ?? session().projectId, table);
        return text(`Deleted table "${table}".`);
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Writing the table down as a setup in the project's files. */
function registerSaveSetup(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'save_setup',
    {
      title: 'Save the table as a setup',
      description:
        'Write the active table as it lies now into setups/<name>.yaml, as Save as setup… in the More menu does: every piece where it lies, locked pieces locked, face-down decks shuffled where they lie. New tables (open_table with `setup`) and Start over can then set up from it. Cards in hands go back in their deck. Refuses to replace a setup of the same name unless `replace` is true.',
      inputSchema: {
        name: z.string().min(1).describe('Name of the setup, such as "Two players".'),
        replace: z.boolean().optional().describe('Replace a setup of the same name.'),
      },
    },
    async ({ name, replace }) => {
      try {
        const table = session();
        const saved = await saveSetup(workspace, table.projectId, table.engine.state, {
          name,
          replace,
        });
        const hands = saved.inHands
          ? ` ${count(saved.inHands, 'piece')} in hands went back in their deck.`
          : '';
        return text(
          `Saved the table as setup "${saved.id}" (${saved.file}).${hands} Start a table from it with open_table { table: "<new name>", setup: "${saved.id}" }.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Creating and checking projects. */
function registerProjectTools(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'create_project',
    {
      title: 'Create a project',
      description:
        'Start a new prototype from the starter template (a card type, a deck and a token), or empty, in a new folder beside the other projects.',
      inputSchema: {
        name: z.string().min(1).describe('Name of the game, such as "Moon Market".'),
        empty: z
          .boolean()
          .optional()
          .describe('Start with no components, inventory or setups instead of the starter.'),
      },
    },
    async ({ name, empty }) => {
      try {
        const entry = await workspace.createProject(name, { empty });
        return text(
          `Created project "${entry.id}" in the folder "${path.relative(workspace.root, entry.dir)}", beside the other projects. Open a table on it with open_table { project: "${entry.id}", table: "table-1" }.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'validate_project',
    {
      title: 'Check a project',
      description:
        'Reload a project from its files and report any problems with file, line and column. Use after editing files directly.',
      inputSchema: { project: projectParam },
      annotations: { readOnlyHint: true },
    },
    async ({ project }) => {
      try {
        const projectId = project ?? session().projectId;
        const problems = await workspace.reload(projectId);
        if (problems.length) return text(`Problems:\n${problems.join('\n')}`);
        const p = workspace.project(projectId);
        return text(
          `${p.manifest.name} loads cleanly: ${Object.keys(p.types).length} types, ${p.components.length} components, ${Object.keys(p.decks).length} decks, ${Object.keys(p.setups).length} setups.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}
