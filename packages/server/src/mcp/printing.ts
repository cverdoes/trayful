// The print page, ready to print: its address with the agent's choices filled in.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { text, type ToolContext } from './context.js';

const inputSchema = {
  only: z
    .array(z.string())
    .optional()
    .describe('Design ids (e.g. "event-card.storm"), component ids or deck names. Default: all.'),
  paper: z
    .enum(['a4', 'letter', 'a3', 'tabloid'])
    .optional()
    .describe("Default: the browser's usual paper."),
  copies: z
    .enum(['every', 'designs'])
    .optional()
    .describe('Every copy in the box, or one of each design. Default every.'),
  sides: z.enum(['both', 'fronts', 'backs']).optional().describe('Default both.'),
  bleed: z
    .number()
    .min(0)
    .max(10)
    .optional()
    .describe('Millimetres the picture runs on past each cut, for a print shop. Default 0.'),
};

type PrintChoices = z.infer<z.ZodObject<typeof inputSchema>>;

/** The print page's address for these choices, which it keeps in its parameters. */
export function printAddress(base: string, project: string, choices: PrintChoices): string {
  const params = new URLSearchParams({ project });
  params.set('print', '');
  const values: [string, string | number | undefined][] = [
    ['paper', choices.paper],
    ['copies', choices.copies],
    ['sides', choices.sides],
    ['bleed', choices.bleed],
    ['only', choices.only?.join(',')],
  ];
  for (const [key, value] of values) if (value !== undefined) params.set(key, String(value));
  return `${base}/?${params.toString().replace('print=&', 'print&')}`;
}

/** The print page tool. `url` is where people open Trayful. */
export function registerPrintTools(server: McpServer, ctx: ToolContext, url = ''): void {
  server.registerTool(
    'print_page',
    {
      title: 'Print page',
      description:
        "The address of the print page of the active project, with the paper, bleed and components chosen. Give it to the person: they open it, print, or press Export images or Export deck sheets there. You cannot print or export yourself, since only a person's browser draws components.",
      inputSchema,
      annotations: { readOnlyHint: true },
    },
    (choices) => text(printAddress(url, ctx.session().projectId, choices)),
  );
}
