---
title: An agent draws a card over MCP
kind: interaction
order: 5
summary: How an AI agent plays the same table as the people, through the same commands.
---

An agent such as Claude Code connects over MCP and calls tools like [[mcp:draw]]. It joins the table under a name of its own with [[mcp:join_table]] ([[server:Players|Players.agent]]) and plays as that player, through exactly the commands a browser sends, so people watch it play and can undo their own moves around it.

## Steps

1. **The connection.** The agent starts [[trayful:mcp]] over stdio ([[cli/mcp.ts]]), which relays to a running `trayful play` if there is one, so people and agent share the table; or it connects over HTTP to [[route:POST /mcp]] ([[server/routes/mcp.ts]]), which keeps an MCP session for each agent ([[server/routes/mcpSessions.ts]]) so who it joined as lasts between requests. Either way [[server:createMcpServer]] builds the server and registers the tools, grouped by what they are for: [[server/mcp/reading.ts]], [[server/mcp/play.ts]], [[server/mcp/tables.ts]] and [[server/mcp/authoring.ts]].
2. **The agent says who it is.** [[mcp:join_table]] takes the name people will see on its moves, and maybe a seat to claim. [[server:Players|Players.agent]] gives back the agent that went by that name before, or a new player, and the tool context remembers it for the rest of the session ([[server/mcp/context.ts]]). Until then, tools that act at the table refuse; reading and designing work.
3. **The agent looks first.** [[mcp:describe_table]] answers with a text summary of the table from [[core:describeTable]], with the hands and bags of other players left out; [[mcp:snapshot]] asks a watching browser to draw the table as a picture.
4. **The tool becomes a command.** The `draw` tool turns its inputs into a [[command:draw]] command and passes it to the tool context's `play` ([[server/mcp/context.ts]]).
5. **All or nothing.** `play` first tries every command on a copy with [[core:applyCommand]] and checks the agent's reach, so a tool call that sends several commands changes everything or nothing. A refusal comes back to the agent as a tool error with the [[core:CommandError]] text.
6. **The same path as a person.** It then runs the commands through [[server:TableSession|TableSession.as]] and [[core:TableEngine|TableEngine.dispatch]] as the player it joined as, labelled "drew a card" for the people watching. From here it is the path in [[concept:drag-onto-a-row]]: the engine applies and records it, and every watcher gets their view.
7. **People see it happen.** The [[message:state]] message carries an [[core:Activity]] marked as the agent's, which the browsers show, with the motion to animate for a roll or a shuffle ([[server:motionOf]]) and the stacks drawn cards came out of ([[server:originsOf]]). Each browser compares the table before and after ([[app:glidesFor]]): what moved slides into place, and what changed gets a ring in the agent's colour for a moment.
8. **The agent waits its turn.** While people watch, the answer waits until the change has played out on their tables ([[server:AgentPace]]), so a quick run of agent moves shows one at a time. `--no-pace` answers straight away.
9. **The agent gets the result.** The tool answers with the objects that changed, as the agent may see them.

## Roles

- [[server/mcp/server.ts]] and its tool modules translate between MCP and commands; they hold no game rules.
- [[core]] treats the agent like anyone else; only [[server:TableSession]] knows it is an agent.
- The tool list on [[concept:index|the overview]] is generated from a running server, see [MCP tools](../surfaces/mcp.html).
