# Write the rules and player aids

Players at your table need the rules, and usually a turn summary or a scoring aid beside them. In Trayful these are Markdown files in the project's `rules/` folder, which everyone at the table can open while they play.

## Write them in the designer

1. Open the designer (**Design** at the top, or **M**) and pick the **Rules** page.
2. Press **New document** and give it a title, such as `Rules` or `Turn summary`. Trayful makes `rules/rules.md` with the title as its heading.
3. Write in the box on the left; on the right you see it as players will. Press **Save** (or **Ctrl+S**).

Start a document for each thing players look up on its own: the full rules, a one-page turn summary, a scoring aid. The **⋯** menu beside **Save** deletes one.

You can write the files in any text editor as well: Trayful picks up a new or changed file in `rules/` at once, on every open table.

## Read them at the table

When a project has rules, a book button sits in the toolbar beside **?**. It opens the **Rules** panel down the right of the table; pick a document from its list at the top when there are several. The panel stays open while you play, so a player can keep the turn summary up through the whole game. Everyone at the table can open it, guests too.

## Pictures and links

Put a picture of the board or an example turn in the rules with an image from the project folder, written from the rules file:

```markdown
![The farm board](../assets/board.svg)
```

A link to a heading, such as `[see Scoring](#scoring)`, jumps to it in the panel; links to web pages open in a new tab. HTML in the Markdown shows as plain text, and pictures from other websites are left out; see [Rules and player aids](../reference/rules.md) for exactly what shows.

## Let an agent read them

An agent playing over MCP reads the rules with `read_rules` before it starts, so it plays by your rules rather than guessing. It can also write them with you: ask Claude to "write a one-page turn summary from the rules" and it adds `rules/turn-summary.md` with `write_rules`, which you see in the panel straight away.

Harvest Moon in [`examples/harvest-moon/rules/`](../../examples/harvest-moon/rules/) has a full rules document and a turn summary to start from.
