# Export decks for Tabletop Simulator

Trayful can lay your cards out on deck sheets, the grid pictures that [Tabletop Simulator](https://store.steampowered.com/app/286160/Tabletop_Simulator/) loads as a deck. Use them for a playtest with people who already play there, or to keep a copy of your prototype outside Trayful.

1. Open your project on a table and pick **Print and export** from the **More** menu.
2. Tick the components to export in the list beside the sheets, as for printing (see [Print and play](print-and-play.md)).
3. Press **Export deck sheets…**, then **Export**. The page draws each card and downloads a ZIP file named after the project.

## What is in the ZIP

| File                     | What it is                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `actions.png`            | The faces of one deck, in a grid. The last cell holds the card back, shown for hidden cards. |
| `actions-back.png`       | The back, when every card in the deck has the same one.                                      |
| `actions-backs.png`      | The backs in the same grid as the faces, when the cards have backs of their own.             |
| `Tabletop Simulator.txt` | What to type into Tabletop Simulator's Custom Deck dialog for each sheet.                    |

The files are named after the deck in your inventory (`deck: actions`), or after the component when its cards are in no deck.

- **Only cards go on sheets**: components that stack and have two sides. Use **Export images…** for tokens, tiles and boards, which Tabletop Simulator loads one picture at a time as a Custom Tile, Token or Board.
- **Every copy** is on the sheet, so three copies of a card are three cards in the deck, whatever the page's copies choice says.
- **A sheet holds 69 cards** at most, 10 across and 7 down with the hidden card. A larger deck goes on several sheets, `actions-1.png`, `actions-2.png` and so on; load each as a deck and put the decks together on the table.
- **No bleed**: Tabletop Simulator shows each cell whole, so the page's bleed is left out.
- A sheet is at most 4096 pixels a side, as Tabletop Simulator advises, and at most 300 dpi. A full sheet of poker cards has cells of 409 × 572 pixels.

## Loading a deck in Tabletop Simulator

1. Choose **Objects**, **Components**, **Custom**, **Deck**, and click the table to place it.
2. In its dialog, choose the face sheet and the back from the ZIP, and fill in **Unique Backs**, **Width**, **Height**, **Number** and **Sideways** as `Tabletop Simulator.txt` says for that sheet.
3. When Tabletop Simulator asks, upload the pictures to the Steam Cloud. Pictures left on your own computer show only for you, not for the other players.

To change a card later, export again and load the new sheets in place of the old ones.

An agent can make the same sheets with the `export_components` MCP tool, `kind: sheets`. They are saved in the project's `exports/sheets` folder, drawn by the table open in your browser; see [Let an agent play](../guide/agents.md).
