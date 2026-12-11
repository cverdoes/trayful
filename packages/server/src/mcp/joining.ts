import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { failure, text, type ToolContext } from './context.js';

/**
 * Joining the table: an agent says who it is, and may claim a seat. Trayful assumes
 * nothing about which agent it is, so two agents at one table are two players, each
 * with their own hand, undo and seat.
 */
export function registerJoining(server: McpServer, ctx: ToolContext): void {
  const { workspace, session, play } = ctx;
  server.registerTool(
    'join_table',
    {
      title: 'Join the table',
      description:
        'Say who you are before you play: the name people will see on your moves, such as your own. Coming back under the same name gives you your hand and seat back. Name a seat to claim it, which makes it yours as sitting down does. You stay this player at every table you open, until you join under another name.',
      inputSchema: {
        name: z.string().min(1).max(40).describe('The name people see you by, such as "Claude".'),
        seat: z
          .string()
          .optional()
          .describe('A free seat surface to claim, from describe_table, such as `red`.'),
      },
    },
    async ({ name, seat }) => {
      try {
        const taken = workspace.players
          .list()
          .find((p) => p.kind === 'person' && p.name.toLowerCase() === name.trim().toLowerCase());
        if (taken) return failure(`${taken.name} is a person here; join under another name.`);
        const player = await workspace.players.agent(name);
        ctx.join(player);
        const intro = `You are ${player.name}, player \`${player.id}\`: your hand is \`hand:${player.id}\`, which only you see.`;
        if (seat === undefined) {
          // Counts the agent as at the table, so people see who joined.
          session().as(player.id, 'joined the table', () => undefined);
          return text(`${intro} Claim a seat with sit if the game has seats.`);
        }
        const sat = await play(`sat down at ${seat}`, [
          { type: 'sit', surface: seat, player: player.id },
        ]);
        return sat.isError ? sat : text(`${intro} You sit at \`${seat}\`.`);
      } catch (err) {
        return failure(err);
      }
    },
  );
}
