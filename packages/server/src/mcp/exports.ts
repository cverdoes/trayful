// Exporting the box: a print page ready to print, or pictures and deck sheets saved in the project.
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ExportRequest } from '@trayful/core';
import { z } from 'zod';
import { saveExport } from '../projects/exports.js';
import { failure, text, type ToolContext } from './context.js';

const inputSchema = {
  kind: z
    .enum(['print', 'images', 'sheets'])
    .describe(
      'print: the address of the print page with these choices. images: a PNG of each side of each chosen design. sheets: Tabletop Simulator deck sheets of the chosen cards.',
    ),
  only: z
    .array(z.string())
    .optional()
    .describe('Design ids (e.g. "event-card.storm"), component ids or deck names. Default: all.'),
  sides: z.enum(['both', 'fronts', 'backs']).optional().describe('print and images. Default both.'),
  bleed: z
    .number()
    .min(0)
    .max(10)
    .optional()
    .describe('print and images: millimetres the picture runs on past each cut. Default 0.'),
  copies: z
    .enum(['every', 'designs'])
    .optional()
    .describe('print: every copy in the box, or one of each design. Default every.'),
  paper: z
    .enum(['a4', 'letter', 'a3', 'tabloid'])
    .optional()
    .describe("print. Default: the browser's usual paper."),
  dpi: z
    .union([z.literal(150), z.literal(300), z.literal(600)])
    .optional()
    .describe('images: dots per inch. Default 300.'),
};

type ExportArgs = z.infer<z.ZodObject<typeof inputSchema>>;

/** The print page's address for these choices, which keeps them in its parameters. */
export function printAddress(base: string, project: string, args: ExportArgs): string {
  const params = new URLSearchParams({ project });
  params.set('print', '');
  const choices: [string, string | number | undefined][] = [
    ['paper', args.paper],
    ['copies', args.copies],
    ['sides', args.sides],
    ['bleed', args.bleed],
    ['only', args.only?.join(',')],
  ];
  for (const [key, value] of choices) if (value !== undefined) params.set(key, String(value));
  return `${base}/?${params.toString().replace('print=&', 'print&')}`;
}

/** The export tool. `url` is where people open Trayful, for the print page's address. */
export function registerExportTools(server: McpServer, ctx: ToolContext, url = ''): void {
  const { workspace, session } = ctx;
  server.registerTool(
    'export_components',
    {
      title: 'Export components',
      description:
        "Export the box for print or for other tools. `print` answers with the address of the print page with these choices filled in, for a person to open and print (you cannot print). `images` and `sheets` are drawn by the table's browser on the host's computer, exactly as on the table, and saved in the project folder's exports/images or exports/sheets, replacing the last export of that kind; sheets come with notes on loading them in Tabletop Simulator. Needs the table open in a browser on the host's computer.",
      inputSchema,
    },
    async (args) => {
      try {
        const projectId = session().projectId;
        if (args.kind === 'print') return text(printAddress(url, projectId, args));
        const request: ExportRequest = {
          kind: args.kind,
          ...(args.only ? { only: args.only } : {}),
          ...(args.kind === 'images'
            ? { sides: args.sides, bleed: args.bleed, dpi: args.dpi }
            : {}),
        };
        const zip = await session().pictures.requestExport(request);
        const saved = await saveExport(workspace, projectId, args.kind, zip);
        const dir = path.join(workspace.project(projectId).dir, saved.folder);
        return text(
          `Saved ${saved.files.length} files in ${saved.folder} of the project (${dir}): ${saved.files.join(', ')}.`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );
}
