# Let an agent play

Trayful is an [MCP](https://modelcontextprotocol.io) server, so agents such as Claude Code or Claude Desktop can read the table and play on it. Their moves show up live in your browser, with a note saying what they did. They undo only their own moves, and you only yours.

## Connect an agent

The simplest way: start the table, then point the agent at it over HTTP.

```sh
npx trayful play my-game
claude mcp add --transport http trayful http://127.0.0.1:4317/mcp   # in another terminal, once
```

Then ask Claude something like "shuffle the deck, deal three cards to two players and play a round". It starts with `describe_table`, which lists every pile and piece with its position.

For clients that start MCP servers themselves (stdio), run `trayful mcp`. It joins the table that `trayful play` has open, or opens the table itself so you can watch at http://127.0.0.1:4317:

```sh
claude mcp add trayful -- npx -y trayful mcp /path/to/my-game
```

In Claude Desktop the same goes in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "trayful": {
      "command": "npx",
      "args": ["-y", "trayful", "mcp", "/path/to/my-game"]
    }
  }
}
```

## Tools for playing

| Tools                                                                                                         | What they do                                       |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `read_rules`                                                                                                  | Read the project's rules and player aids           |
| `describe_table`, `query_objects`, `snapshot`                                                                 | Read the table as text or JSON, or as a PNG image  |
| `move`, `flip`, `rotate`, `stack`, `draw`, `deal`, `take`, `layout`, `shuffle`, `roll`, `set_counter`, `lock` | Play, the same moves people make                   |
| `undo`, `redo`, `get_history`, `reset_table`                                                                  | Its own undo, the history, and a fresh table       |
| `start_playtest`, `end_playtest`, `add_note`, `list_playtests`, `read_playtest`                               | Record a playtest, note things, read the logs back |

Agents can aim moves at board spots by name, such as `main-board/fields/3`, or deal into a whole drop area such as `main-board/market`; `describe_table` lists every drop area and which spots are free. Face-down cards stay hidden from the agent unless it asks with `reveal: true`. Before it plays, the agent joins the table with `join_table`, under the name you will see on its moves, and may claim a free seat; it then has its own hand, such as `hand:claude`. Several agents can play at one table, each under its own name, with its own hand and undo. An agent can deal into anyone's hand with `hand:<player>`, but never sees other players' hands. MCP is only offered on your own computer, never to guests. `snapshot` needs the table open in a browser, since the browser draws the picture. Resources give the full table state, the project, each component, the file format schemas and these docs (`trayful://docs`).

### Recording a playtest

A playtest is one sitting at a table, recorded from start to end. Start one from the table (see [Playtests](playing.md#playtests)), or ask the agent to (`start_playtest`), and Trayful writes a log to the project's `playtests/` folder as you play: every change, who came and went, and which version of the components was on the table. That version is the `version` label from `trayful.yaml`, a fingerprint of the project files and, on a git-backed Trayful, the commit; if you edit a component during the game, the log notes the new version from that moment. Ending it (`end_playtest`) keeps the log as `playtests/<day>-<table>-<n>.jsonl`. It also asks the people who played the questions at the end (see [Playtests](playing.md#playtests)); their answers are added to the log as they come in, and `read_playtest` gives them with the average rating. With `at`, `read_playtest` gives the table of a finished playtest at that step instead, every hand included, so an agent can look at the position where a note was written. If Trayful stops in between, the playtest goes on when the table opens again.

The log is a file in your project, so it travels with it in git and in a zip; everyone at the table is recorded, so tell your testers. Ask the agent to read the logs back (`list_playtests`, `read_playtest`), for example to compare how two versions played. The [playtest log reference](../reference/playtest.md) describes the file.

## Building with an agent

Agents can also build your prototype with you: ask Claude for "an event card with a title, a rule text and a season band, and a deck of six events", and it writes the component into your library, puts the cards in the box and looks at a picture of the result, while the new deck appears on your table. Every change is checked first, so an agent cannot leave your project broken. See [Let an agent build components](../howto/agent-builds-components.md).

Trayful also serves a [skill](../../skills/trayful/SKILL.md) that teaches agents how to work with it: the design loop, recipes for decks, tracks and boards, and the things that trip agents up. Agents that support skills over MCP find it on their own, as `skill://trayful/SKILL.md`, always in the version of the Trayful they are connected to; the server instructions point other agents to it. For agents that do neither, `npx trayful skill` copies it into your game's repository. See [Use Trayful from your game's repository](../howto/game-repository.md).

| Projects and authoring tools                                                     | What they do                                                               |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `list_projects`, `open_table`, `duplicate_table`, `rename_table`, `delete_table` | Find projects and tables, and switch the table the agent plays on          |
| `create_project`, `validate_project`                                             | Start a project from the starter template, or empty; check one after edits |
| `save_setup`                                                                     | Write the table as it lies into a setup new tables can start from          |
| `list_setups`, `read_setup`, `create_setup`, `write_setup`                       | See the setups, and read, write or change one as YAML                      |
| `preview_setup`                                                                  | What a setup lays out for a number of players, without setting up a table  |
| `rename_setup`, `delete_setup`, `set_default_setup`                              | Rename or delete a setup, and choose the one new tables start from         |
| `write_rules`, `delete_rules`                                                    | Write, change or delete the rules and player aids, as Markdown             |
| `migrate_project`                                                                | Rewrite a `trayful/1` project in the current file format                   |
| `upsert_type`, `rename_type`, `remove_type`, `set_inventory`, `add_asset`        | Change components, what is in the box, and artwork                         |
| `pull_sheet`                                                                     | Pull the Google Sheets inventory entries name into their CSV files         |
| `render_component`                                                               | A picture of one component, as people will see it                          |
