# Tables and setups

A table is one game in progress. A project can have as many as you like, all from the same components.

## Your tables

A new table starts from the setup named in `trayful.yaml`; Harvest Moon's puts the board in the middle, deals the market and lines up the workers. The table is saved to `tables/table-1.json` inside the project folder as you play, and reopens where you left off.

The table's name, after the project's at the top, is the host's menu of tables:

- **New table:** another playtest, set up by any of the project's setups.
- **Duplicate:** try two moves from the same position.
- **Delete:** remove a table you no longer need.

Guests play at the table they were invited to, and do not get this menu.

**Start over** in the toolbar's **More** menu sets the table up again from the project files, with the same setup it was made from. You can undo it.

## Save a table as a setup

To keep a table as it lies, pick **Save as setup…** in **More** and give it a name. Trayful writes it to the project's `setups/` folder, and **New table** can set up from it from then on.

> **What a saved setup keeps.** Each piece where it lies, decks shuffled where they lie face down, and any surfaces. Cards in hands are not dealt again; they go back in their deck.

## Print and export

**Print and export** in **More** opens [print-and-play](../howto/print-and-play.md) sheets with your components at real size, on A4, Letter or other paper.

## Surfaces

A table can also have [surfaces](../reference/surfaces.md): separate play spaces, such as a farm for each player, each in a tile of its own with its own pan and zoom.

- The chips under the toolbar switch tiles on and off, or show just yours and the Centre.
- Drag pieces from tile to tile, or drop them on a chip.
- **1** … **9** shows one tile on its own, or goes back.

![Harvest Moon with a farm for each player: the village board in a large tile on the left, the red and green farms in tiles on the right, and a chip for each surface under the toolbar](../../.github/readme/surfaces.png)

> **Try it.** Harvest Moon's `2-player-farms` setup gives each player a farm, with two action cards waiting in their hand. Start a table with `--setup 2-player-farms` to see it.
