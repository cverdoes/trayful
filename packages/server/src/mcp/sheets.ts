import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { pullSheet } from '../projects/sheets.js';
import { readTray } from '../projects/tray.js';
import { failure, projectParam, text, type ToolContext } from './context.js';

/** Pulling the Google Sheets that inventory entries name into their CSV files. */
export function registerSheetTool(server: McpServer, ctx: ToolContext): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'pull_sheet',
    {
      title: 'Pull Google Sheets into CSV files',
      description:
        'Replace the rows of the CSV file an inventory entry reads (`from`) with those of the Google Sheet it names (`sheet`). The sheet must be shared so anyone with the link can view it. A sheet whose rows break the project is not written, and the problems are reported. Link a sheet by giving an entry `sheet` with set_inventory.',
      inputSchema: {
        project: projectParam,
        type: z.string().describe('Component type id whose entries to pull.'),
        entry: z
          .int()
          .min(0)
          .optional()
          .describe(
            "The entry's place among the type's inventory entries, from 0. Default: every entry of the type that names a sheet.",
          ),
      },
    },
    async ({ project, type, entry }) => {
      try {
        const projectId = project ?? session().projectId;
        const { entries } = await readTray(workspace, projectId, type);
        const places =
          entry === undefined
            ? entries.flatMap((e, i) => (typeof e.sheet === 'string' ? [i] : []))
            : [entry];
        if (places.length === 0) return failure(new Error(`No entry of "${type}" names a sheet.`));
        const files: string[] = [];
        for (const place of places) {
          const tray = await pullSheet(workspace, projectId, type, place);
          files.push(String(tray.entries[place]?.from));
        }
        return text(
          `Pulled ${files.join(', ')} from Google Sheets. Open tables show the change already.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}
