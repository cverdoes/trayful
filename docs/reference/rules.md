# Rules and player aids

A project's rules, turn summaries, scoring aids and any other text players need at the table are Markdown files in the project folder. Players read them in the **Rules** panel beside the table, you write them on the designer's **Rules** page or in any text editor, and agents read them over MCP before they play.

## Where they are

By default every `.md` file in the project's `rules/` folder is a rules document, in order of file name:

```text
my-game/
  trayful.yaml
  rules/
    rules.md
    turn-summary.md
```

To choose the files and their order, list them in `trayful.yaml` as `rules`, as paths or glob patterns, the same way as `setups`:

```yaml
rules: [rules/rules.md, rules/turn-summary.md, rules/*.md]
```

A file matched twice is shown once, where it first comes. A listed path that matches no file is an error, as for setups; a listed file that does not end in `.md` is left out with a warning, and the game still plays.

## Titles

A document's title, in the panel and on the Rules page, is the text of its first level-one heading (`# Turn summary`). A file without one is titled by its file name.

## What they can show

Rules are written in [GitHub-flavoured Markdown](https://github.github.com/gfm/): headings, lists, **bold** and *italic*, tables, quotes and code. Because a project can come from someone else, a few things are left out on purpose:

| Markdown                               | Shows                                                                                                                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[Scoring](#scoring)`                  | A link to a heading in the same document. The heading's anchor is its text in lower case, with spaces as dashes.                                          |
| `[BoardGameGeek](https://…)`           | A link to a web page (`http`, `https` or `mailto`), which opens in a new tab.                                                                             |
| `[Setup](setup.md)` and other links    | The link's text only.                                                                                                                                     |
| `![The board](../assets/board.svg)`    | An image from the project folder: `.svg`, `.png`, `.jpg`, `.gif` or `.webp`. The path starts from the rules file, as on GitHub. |
| `![Track](https://…)`                  | The image's text only: images never come from other websites.                                                                                             |
| `<b>`, `<img>`, `<script>` and other HTML | The HTML as text. Nothing in a rules document runs.                                                                                                     |

## For agents

`read_rules` gives every rules document of a project, each after a comment naming its file; the server tells agents to read them before playing. `write_rules` replaces a document, or starts a new one in `rules/` named after its first heading, and `delete_rules` deletes one. The project resource (`trayful://project/<id>/manifest`) lists each document's file and title.

## Example

Harvest Moon's turn summary, [`rules/turn-summary.md`](../../examples/harvest-moon/rules/turn-summary.md):

<!-- example: examples/harvest-moon/rules/turn-summary.md -->

```markdown
# Turn summary

On your turn, do **one**:

1. **Work a field**: worker on an empty field, gain 1 grain.
2. **Buy a card**: pay its cost, do what it says, refill the market.
3. **Rest**: take your workers back, gain 1 coin.

Grain changed? Move your score marker.

The game ends when the market cannot be filled: finish the round, most grain wins.
```
