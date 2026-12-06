// The project's setups, as the designer's Project page shows them: listing and reading
// them, editing one as YAML, renaming and deleting one, and choosing the default.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { setupSummaries } from '@trayful/core';
import { rangeText, type ResolvedProject } from '@trayful/formats';
import { z } from 'zod';
import { SetupsInTheWay } from '../projects/authoring.js';
import { fileText, saveFileText } from '../projects/projectFiles.js';
import { deleteSetup, renameSetup, setDefaultSetup, setupFile } from '../projects/setupFiles.js';
import { count, failure, projectParam, text, type ToolContext } from './context.js';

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
