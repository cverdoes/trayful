import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ToolContext } from './context.js';

const Player = z.string().describe('Player id, from describe_table, such as `claude`.');

/**
 * Tools for turns: whose turn it is and the round, kept as a reminder at the table.
 * Turns never stop anyone moving, the agent included.
 */
export function registerTurnTools(server: McpServer, ctx: ToolContext): void {
  const { play } = ctx;
  server.registerTool(
    'end_turn',
    {
      title: 'End the turn',
      description:
        "Pass the turn on: to the next player in turn order (the seats in their order, or the table's own list while nobody sits), starting a new round after the last; on everyone's turn, start the next round. Turns are a reminder only: nobody is stopped from moving, so end your turn when you are done, and wait for yours with wait_for_events and `until: my-turn`.",
      inputSchema: {},
    },
    () => play('ended a turn', [{ type: 'endTurn' }]),
  );

  server.registerTool(
    'set_turn',
    {
      title: 'Say whose turn it is',
      description:
        'Say whose turn it is and which round, starting to keep turns at the table if nobody does yet (only while a playtest records: start_playtest first); or stop keeping them. Left out, the player stays whose turn it was, or for new turns is the first in turn order. Turns are a reminder only: they never stop anyone moving.',
      inputSchema: {
        player: Player.optional().describe('The player whose turn it is now.'),
        everyone: z
          .boolean()
          .optional()
          .describe("Make it everyone's turn, for a round people play at the same time."),
        round: z.number().int().min(1).optional().describe('The round, counting from 1.'),
        order: z
          .array(Player)
          .optional()
          .describe(
            'Who takes turns, in order, while nobody sits at a seat. Once anyone sits, turns go round the seats.',
          ),
        stop: z.boolean().optional().describe('Stop keeping turns at the table.'),
      },
    },
    ({ player, everyone, round, order, stop }) =>
      stop
        ? play('stopped keeping turns', [{ type: 'stopTurns' }])
        : play('set whose turn it is', [{ type: 'setTurn', player, everyone, round, order }]),
  );
}
