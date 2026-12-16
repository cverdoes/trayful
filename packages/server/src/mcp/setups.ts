// The project's setups, as the designer's Project page shows them: listing and reading
// them, writing one as YAML, renaming and deleting one, and choosing the default; and
// seeing what one lays out without setting up a table.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createTable, describeTable, setupSummaries } from '@trayful/core';
import { rangeText, type ResolvedProject } from '@trayful/formats';
import { z } from 'zod';
import { newSeed } from '../play/tableFiles.js';
import { SetupsInTheWay } from '../projects/authoring.js';
import { fileText, saveFileText } from '../projects/projectFiles.js';
import { createSetup } from '../projects/savedSetups.js';
import { deleteSetup, renameSetup, setDefaultSetup, setupFile } from '../projects/setupFiles.js';
import { count, failure, playersParam, projectParam, text, type ToolContext } from './context.js';

const setupParam = z.string().describe('Setup id (its file name), from list_setups.');

/**
 * `fromSetups` for the tools that take things out of the box: a change that only
 * setups stand in the way of takes the steps that use it out of them too.
 */
export const fromSetupsParam = z
  .boolean()
  .optional()
  .describe(
    'When setups use what this takes away, take those steps out of the setups too, rather than refusing the change.',
  );

/** A refusal, telling the agent how to go ahead when only setups stand in the way. */
export function refused(err: unknown): CallToolResult {
  const result = failure(err);
  if (err instanceof SetupsInTheWay) {
    result.content.push({
      type: 'text',
      text: 'Call again with fromSetups: true to take those steps out of the setups too, or change the setups first (read_setup, write_setup).',
    });
  }
  return result;
}

/** Tools for the project's setups. */
export function registerSetupTools(server: McpServer, ctx: ToolContext): void {
  registerReadTools(server, ctx);
  registerPreviewTool(server, ctx);
  registerCreateTool(server, ctx);
  registerWriteTool(server, ctx);
  registerManageTools(server, ctx);
}

/** One line per setup: its id, name, file, steps, players, and whether it is the default. */
function setupLines(project: ResolvedProject): string {
  const summaries = setupSummaries(project);
  if (!summaries.length) {
    return 'This project has no setups; new tables lay everything out in rows. save_setup writes the table as it lies into one.';
  }
  const lines = summaries.map(({ id, name, players }) => {
    const setup = project.setups[id]!;
    const details = [
      setup.file,
      count(setup.steps.length, 'step'),
      ...(players ? [`for ${rangeText(players)} players`] : []),
      ...(project.manifest.setup === id ? ['the default'] : []),
    ];
    return `- ${id}: "${name}" (${details.join(', ')})`;
  });
  const none = project.manifest.setup ? '' : '\nNo default: new tables lay everything out in rows.';
  return `Setups:\n${lines.join('\n')}${none}`;
}

/** Listing the setups, and reading one as YAML. */
function registerReadTools(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'list_setups',
    {
      title: 'List the setups',
      description:
        "The project's setups: id, name, file, how many steps, the players each is for, and which one new tables start from.",
      inputSchema: { project: projectParam },
      annotations: { readOnlyHint: true },
    },
    ({ project }) => {
      try {
        return text(setupLines(workspace.project(project ?? session().projectId)));
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'read_setup',
    {
      title: 'Read a setup',
      description:
        'The YAML of one setup file, as it is written, to change with write_setup. The format is in trayful://docs/reference/setup.md.',
      inputSchema: { project: projectParam, setup: setupParam },
      annotations: { readOnlyHint: true },
    },
    async ({ project, setup }) => {
      try {
        const projectId = project ?? session().projectId;
        const file = setupFile(workspace.project(projectId), setup);
        return text((await fileText(workspace, projectId, file)).text);
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** What a setup lays out, on a table made only to look at. */
function registerPreviewTool(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'preview_setup',
    {
      title: 'Preview a setup',
      description:
        'What a setup lays out, for a number of players, without opening or changing any table: the surfaces and seats in play, every pile and piece where it ends up, and how many cards each seat hand gets, as describe_table words it. Face-down cards stay hidden. Components the setup does not use wait below it, out of the box. Use it to check a setup after create_setup or write_setup, and for each player count it is for.',
      inputSchema: {
        project: projectParam,
        setup: setupParam,
        players: playersParam,
        seed: z.int().optional().describe('Seed for the shuffles, to compare two setups alike.'),
      },
      annotations: { readOnlyHint: true },
    },
    ({ project, setup, players, seed }) => {
      try {
        const resolved = workspace.project(project ?? session().projectId);
        setupFile(resolved, setup);
        const table = createTable(resolved, {
          name: 'preview',
          setup,
          players,
          seed: seed ?? newSeed(),
        });
        const counted = table.setup ? table.setup.players : undefined;
        const heading = `Setup "${setup}"${counted === undefined ? '' : ` for ${count(counted, 'player')}`}, laid out on a table made only to look at:`;
        return text(
          `${heading}\n\n${describeTable(table, resolved.types, { viewer: ctx.joined()?.id })}`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Writing a new setup from YAML. */
function registerCreateTool(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'create_setup',
    {
      title: 'Create a setup',
      description:
        'Write a new setup from YAML into setups/<name>.yaml (see trayful://docs/reference/setup.md): `steps` that place components and decks at positions or drop areas, deal and shuffle; `players` and `seats` with `for: seat` steps for a setup that takes a player count. `name` becomes its `name`. Checked like every edit: a setup with a problem is refused with the file, line and column, and nothing is written. Then use preview_setup to see what it lays out. To write down a table as it lies instead, use save_setup.',
      inputSchema: {
        project: projectParam,
        name: z.string().min(1).describe('Name of the setup, such as "Three players".'),
        yaml: z
          .string()
          .min(1)
          .describe(
            'The setup file, such as "steps:\\n  - place: { deck: events }\\n    at: [20, 20]\\n  - shuffle: events".',
          ),
        replace: z.boolean().optional().describe('Replace a setup of the same name.'),
      },
    },
    async ({ project, name, yaml, replace }) => {
      try {
        const projectId = project ?? session().projectId;
        const made = await createSetup(workspace, projectId, yaml, { name, replace });
        return text(
          `Created setup "${made.id}" (${made.file}). See what it lays out with preview_setup { setup: "${made.id}" }, and start a table from it with open_table { table: "<new name>", setup: "${made.id}" }.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Replacing a setup's YAML, as the Project page's editor does. */
function registerWriteTool(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'write_setup',
    {
      title: 'Change a setup',
      description:
        "Replace one setup file with new YAML, such as read_setup's with steps changed or taken out (see trayful://docs/reference/setup.md). Checked like every edit: a change that breaks the project is refused and nothing is written. Tables already set up keep what is on them; Start over uses the new steps. To make a new setup, lay out a table and use save_setup.",
      inputSchema: {
        project: projectParam,
        setup: setupParam,
        yaml: z.string().min(1).describe('The whole file, as YAML.'),
      },
    },
    async ({ project, setup, yaml }) => {
      try {
        const projectId = project ?? session().projectId;
        const file = setupFile(workspace.project(projectId), setup);
        await saveFileText(workspace, projectId, file, { text: yaml });
        return text(`Wrote setup "${setup}" (${file}).`);
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** Renaming and deleting setups, and choosing the one new tables start from. */
function registerManageTools(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'rename_setup',
    {
      title: 'Rename a setup',
      description:
        'Give a setup a new name, the one people see. Its id, the file name that tables and trayful.yaml use, stays as it is.',
      inputSchema: {
        project: projectParam,
        setup: setupParam,
        name: z.string().min(1).describe('New name, such as "Two players".'),
      },
    },
    async ({ project, setup, name }) => {
      try {
        const renamed = await renameSetup(workspace, project ?? session().projectId, setup, name);
        return text(`Setup "${renamed.id}" is now called "${renamed.name}".`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'delete_setup',
    {
      title: 'Delete a setup',
      description:
        'Delete a setup file. If it was the default, trayful.yaml stops naming it, and new tables lay everything out in rows until set_default_setup picks another. Tables set up from it keep what is on them.',
      inputSchema: { project: projectParam, setup: setupParam },
      annotations: { destructiveHint: true },
    },
    async ({ project, setup }) => {
      try {
        const deleted = await deleteSetup(workspace, project ?? session().projectId, setup);
        return text(`Deleted setup "${deleted.id}" (changed ${deleted.files.join(', ')}).`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    'set_default_setup',
    {
      title: 'Choose the default setup',
      description:
        'Choose the setup new tables start from (`setup` in trayful.yaml), or false for none, so new tables lay everything out in rows.',
      inputSchema: {
        project: projectParam,
        setup: z
          .union([z.string(), z.literal(false)])
          .describe('Setup id from list_setups, or false for none.'),
      },
    },
    async ({ project, setup }) => {
      try {
        const id = setup === false ? null : setup;
        await setDefaultSetup(workspace, project ?? session().projectId, id);
        return text(
          id === null
            ? 'New tables now start with no setup.'
            : `New tables now start from setup "${id}".`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}
