# Playing on the table

The first time you open the table, a short tour shows you around it, one part at a time. Close it at any step with **Esc** or the cross; it comes back the next time you open the table until you tick **Don't show this again** or go through to the end. **Take the tour** in the toolbar's **More** menu, or in the help (**?**), shows it again. Each browser remembers the choice.

## Moving pieces

Drag a piece to move it. While you drag, the board spots it may go to light up, and dropping it near one snaps it in; pieces on a board move along with the board. Drag the top card off a pile to draw it, and drop cards on a pile to stack them; hold Shift to drag a whole pile. Pieces sharing a group spot, like markers on a score track, stay separate: click one to list them all and pick the one you want. Double-click a card to flip it or a die to roll it. Click to select, Shift+click or Shift+drag on empty table to select several, then use the buttons in the bar that slides out under the toolbar while something is selected (with their names where the window has room, otherwise icons named in their tooltips; the ones used now and then, such as **Deal…**, **Look…**, fanning a pile and locking, wait in the menu after them, and the cross at its end clears the selection), or the keys: **F** flip, **Q**/**E** rotate, **D** draw, **S** shuffle, **V** fan or spread a pile out (then drag out any card), **R** roll, **+**/**−** counters, **L** lock or unlock (setups can lock a board in place), **H** shrink your hand to a bubble and back, **M** switch to the [designer](../howto/design-components.md) and back (the host only), **Ctrl+Z** undo. When someone else moves, a line at the bottom says who did what for a few seconds; the clock button beside undo lists the last 20 moves at the table, yours too, with the time each was made, so you can catch up after looking away. To show the others where you mean, hold **Alt** (Option on a Mac) and click a spot, or press **P** with the pointer over it: everyone at the table sees a ripple there in your colour with your name, for a moment. Pointing changes nothing on the table and is not recorded. With two or more loose pieces selected on one surface, **Arrange** in that bar lines them up along an edge or the middle, spaces them out evenly, or lays them out in a grid, as one move you can undo. **Snap to a grid** in **More** (or **G**) makes pieces you drop at a free spot land on a 10 mm grid, so rows line up; spots on boards still take the pieces near them, and each browser remembers the choice. To look through a face-down pile without the others seeing, select it and pick **Look…** in the bar's menu for the selection (or press **K**), then pick the whole pile or its top few cards: only you see them, top first, and you can take one into your hand, put one on top or at the bottom, or shuffle the pile when you are done. The others see who is looking through which pile while you do. Hold Shift as you press **D** or **Draw** to choose how many cards to draw, from the top or the bottom of the pile, and whether they land beside it or in your hand. To deal, select a pile and pick **Deal…** in the bar's menu for the selection, then pick how many cards each: they go one at a time round everyone at the table, starting left of you, into their hands. On a table with seats, it deals to the players sitting at them, in the order of the seats. Hold **Space** over a piece to see it large in the middle of the screen, so its text is easy to read (a board shows with everything on it); a quick tap keeps it there until the next. When the project has [rules and player aids](../howto/rules-and-player-aids.md), the book button beside **?** opens them in a panel down the right, which stays open while you play. Drag empty table to pan, scroll to zoom, **0** to fit, **?** for all shortcuts.

On a tablet, drag with one finger as you would with a mouse and tap to select. Pinch with two fingers to zoom, slide two fingers to pan, double-tap a card to flip it or a die to roll it, and hold a finger still on a piece to see it large; the next touch puts it away. Hold a finger still on empty table or on a board to point there for everyone, as Alt+click does. Buttons grow to a size a finger can hit.

## Tables

A new table starts from the setup named in `trayful.yaml` (Harvest Moon's puts the board in the middle, deals the market and lines up the workers). The table is saved to `tables/table-1.json` inside the project folder as you play, and reopens where you left off. **Start over** in the toolbar's **More** menu sets the table up again from the project files, with the same setup it was made from (you can undo it). The table's name after the project's, at the top, is the host's menu of tables (guests play at the table they were invited to): make a **new table** for another playtest, set up by any of the project's setups, **duplicate** one to try two moves from the same position, or delete one. To keep a table as it lies, pick **Save as setup…** in **More** and give it a name: Trayful writes it to the project's `setups/` folder, with each piece where it lies, decks shuffled where they lie face down and any surfaces, and **New table** can set up from it from then on. Cards in hands are not dealt again; they go back in their deck. **Print and export** in **More** opens [print-and-play](../howto/print-and-play.md) sheets with your components at real size, on A4, Letter or other paper.

## Playtests

To keep a record of a game, pick **Start playtest** in **More**. Trayful writes everything that happens at the table to the project's `playtests/` folder: every move, who came and went, and which version of the components was played (the `version` label in `trayful.yaml`, a fingerprint of the project files and, on a git-backed Trayful, the commit). Edit a component during the game and the record notes the new version from that moment. While it runs, everyone at the table sees **Recording** in the toolbar, so tell your playtesters; click it and pick **End playtest…** to see what was recorded (how long it ran, who played, the moves, the notes and, if you kept turns, the rounds and turns), then **Save** it, **Discard** it, or **Keep recording**. Discard deletes the log and asks nobody anything; either way the table stays as it is. A playtest still running when Trayful stops goes on when the table opens again.

While a playtest runs, anyone who joined the table can write down what they notice: press **N**, or the note button beside **Recording**, and type a line or two. A note is about the pieces you have selected, if any, and lands in the record after the latest move. Only you, the host, read the notes: the chip counts them for you, and the Playtests page shows them among the moves. When a second person joins and nothing is being recorded, Trayful offers to start a playtest; nothing is recorded until you say so.

When you end a playtest, everyone who played is asked three questions, as prompts they answer at the table: how much they enjoyed it (1 to 5), whether anything was confusing, and what they would change first. The questions stay open after the game, so a tester who already left answers them the next time they open the table, even after Trayful restarted. Each answer is added to the record as it comes in, with who gave it. To ask your own questions, or to collect the answers without names, say so in `trayful.yaml`:

```yaml
playtest:
  anonymous: true
  questions:
    - text: How much did you enjoy it?
      answer: rating # 1 to 5; the first rating is averaged on the Playtests page
    - text: Which round dragged?
      answer: choice
      options: [First, Middle, Last]
    - text: What would you change first? # answered in words
```

An empty list, `questions: []`, asks nothing. Agents at the table are not asked; their notes say what they noticed.

**Playtests**, beside **Design** and **Play** at the top, lists every playtest of the project: when, at which table, who played, how long, on which version and the average rating. Open one to read the answers and what happened, a line for each moment and each note, and **Copy as Markdown** to paste it into your notes. The page shows only what everyone at the table could see, so it never names the cards in someone's hand. Once a playtest has ended, its timeline doubles as a replay: click a line to see the table as it stood at that moment, and step through the game with the arrow buttons or the **←** and **→** keys (**Home** and **End** jump to the start and the end). The replay shows everything, every player's hand face up below the table, and draws the cards as they were at that moment, also when you edited them during the game. It only shows the game; nothing you do there changes a table. To get rid of a playtest you no longer need, press the bin in its row or **Delete** on its page; that deletes its log from the project's `playtests/` folder and cannot be undone. A playtest still recording cannot be deleted. An agent can start, end and read playtests as well (see [Working with agents](agents.md#recording-a-playtest)).

## Surfaces

A table can also have [surfaces](../reference/surfaces.md): separate play spaces such as a farm for each player, each in a tile of its own with its own pan and zoom. The chips under the toolbar switch tiles on and off, or show just yours and the Centre; drag pieces from tile to tile or drop them on a chip. Harvest Moon's `2-player-farms` setup gives each player a farm with two action cards waiting in their hand (`--setup 2-player-farms`).

![Harvest Moon with a farm for each player: the village board in a large tile on the left, the red and green farms in tiles on the right, and a chip for each surface under the toolbar](../../.github/readme/surfaces.png)

## Turns

While a [playtest](#playtests) records, Trayful can keep track of whose turn it is, as a reminder for everyone at the table; outside a playtest the table stays freeform. Press **Take turns** beside **Recording** (anyone at the table can): a chip in the toolbar then says the round and whose turn it is, such as "Round 3 · Ben", and the seat of the player whose turn it is gets a ring in their colour. The player whose turn it is gets an **End turn** button beside the chip, which passes the turn to the next player and starts a new round after the last. Turns go round the seats in their order; at a table without seats, they go round the people who were at the table when turns started.

The chip is a menu anyone can use: end the turn for someone who forgot, make it another player's turn (for a snake draft, or someone taking an extra turn), make it everyone's turn for a round people play at the same time, start the next round, or stop keeping turns. Ending the playtest stops turns too. Turns never stop anyone moving: anyone can still move any piece at any time, and changing the turn can be undone like any move. Every turn is written to the playtest's log, and its page on **Playtests** shows the rounds played and, for each player, how many turns they took, how long a turn took them on average and the longest they waited for their next one: the downtime to look out for.

## Options

Options for `trayful play`, after the folder:

| `trayful play` option | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `--project <id>`      | In a folder of projects, the one to open first                |
| `--table <name>`      | Open or create another saved table, e.g. `--table b`          |
| `--seed <n>`          | Shuffle seed for a new table, for repeatable games            |
| `--setup <name>`      | Setup for a new table; `none` lays everything out             |
| `--players <n>`       | Players to set up a new table for, if its setup takes a count |
| `--port <n>`          | Use another port than 4317                                    |
| `--no-open`           | Do not open a browser window                                  |
| `--share`             | Let others on your network join, by invite link               |
| `--tunnel`            | Let others anywhere join, through a Cloudflare tunnel         |
| `--container`         | Run inside a container; see [Run it in Docker](docker.md)     |
| `--no-pace`           | Answer agents at once, not after people have seen each move   |
| `--yes`               | Serve a folder with other files in it without asking first    |
