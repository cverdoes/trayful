# Use Trayful from your game's repository

If your game has a repository of its own, with its rules, notes and card lists, keep the Trayful prototype inside it. Your agent can then read the rules, build the components on the table, and play a round, all in one session.

## Put the prototype in the repository

Make a project folder next to your rules, for example `prototype/`:

```sh
cd my-game
npx trayful new prototype --name "My Game"
```

Trayful treats the top of your repository as the folder your prototypes live in. It keeps the players who joined, and their keys, in `.trayful/` there; that folder leaves itself out of git, so it is never committed. `prototype/tables/` holds the saved tables. Add it to your `.gitignore` unless you want playtest positions in your history:

```
prototype/tables/
```

Everything else in `prototype/` is plain text and images, so the prototype is versioned with the rules. **New project…** in the table menu starts another prototype beside it, such as `prototype-v2/`.

## Add the Trayful skill

Trayful's MCP server serves its skill as `skill://trayful/SKILL.md`, so an agent that supports skills over MCP gets it as soon as it connects, always matching the Trayful it is connected to. You only need a copy in the repository for agents that don't. From the root of your repository:

```sh
npx trayful skill
```

This writes `.claude/skills/trayful/`, a [skill](../../skills/trayful/SKILL.md) that tells Claude Code how to work with Trayful: read the docs before designing, check every component with `render_component`, run `validate_project` after editing files by hand, and play fair with hidden cards. It also has worked recipes for decks from tiled images, score tracks, boards and decks from spreadsheets. Commit it, so every session in the repository has it. Run `npx trayful skill` again after updating Trayful, to bring it up to date.

Other agents can read the same files: point them at `.claude/skills/trayful/SKILL.md` from your `AGENTS.md` or their own instructions file.

## Connect the agent

Start the table, then add Trayful to Claude Code once:

```sh
npx trayful play prototype
claude mcp add --transport http trayful http://127.0.0.1:4317/mcp
```

Keep the table open in your browser while you work: the agent's pictures of components and of the table are drawn there.

## Ask for what you want

For example:

- "Read the rules in `rules.md` and make the action cards they describe, as a deck."
- "Make a deck from `art/creatures.png`, a sheet of four by three cards."
- "Create a score tracker from 0 to 20 for four players."
- "Add a board with a market of five card slots and a supply."
- "Deal three cards each and play a round against me."
- "Walk us through the first round of the rules in `rules.md`, and tell each of us when it is our turn."

Clients that offer an MCP server's prompts as commands have these asks ready made, with blanks to fill in. In Claude Code they are `/trayful:deck-from-image`, `/trayful:deck-from-csv`, `/trayful:score-track`, `/trayful:board`, `/trayful:play-a-turn` and `/trayful:run-game`.

Since the prototype is in the agent's workspace, it can copy your images straight into `prototype/assets/`, which works for files of any size, and write setups, which have no tool of their own. The table reloads as soon as a file changes.

The agent can also run the game for you and the people you play with. It asks players with prompts that appear in a panel above their hand: a message, a yes or no question, a choice, pieces or a place to click on the table, or a number or a few words to type. A tutorial step can show as a bubble next to the piece it explains. The agent follows every move and answer as it happens, so it can explain the rules, say whose turn it is or ask "Take 2 coins or draw a card?". In Claude Code, `/trayful:run-game` starts this. It never stops anyone from moving pieces; it only advises.
