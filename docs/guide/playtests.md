# Record a playtest

A playtest is a record of one game: every move, who came and went, the notes players made and their answers at the end. Pick **Start playtest** in the toolbar's **More** menu to begin.

## While it records

- Everyone at the table sees **Recording** in the toolbar, so tell your playtesters.
- Anyone who joined can write down what they notice: press **N**, or the note button beside **Recording**, and type a line or two. A note is about the pieces you have selected, if any, and lands after the latest move.
- Only you, the host, read the notes. The chip counts them for you.

> **Where it goes.** Trayful writes the record to the project's `playtests/` folder, with which version of the components was played: the `version` label in `trayful.yaml`, a fingerprint of the project files and, on a git-backed Trayful, the commit. Edit a component during the game and the record notes the new version from that moment.

When a second person joins and nothing is being recorded, Trayful offers to start a playtest. Nothing is recorded until you say so. A playtest still running when Trayful stops goes on when the table opens again.

## End a playtest

Click **Recording** and pick **End playtest…**. It sums up what was recorded: how long it ran, who played, the moves, the notes and, if you kept turns, the rounds and turns. Then:

- **Save** keeps it.
- **Discard** deletes the log and asks nobody anything.
- **Keep recording** goes on.

Either way the table stays as it is.

## Questions at the end

When you end a playtest, everyone who played is asked three questions at the table:

1. How much did they enjoy it (1 to 5)?
2. Was anything confusing?
3. What would they change first?

The questions stay open after the game, so a tester who already left answers them the next time they open the table, even after Trayful restarted. Each answer is added to the record as it comes in, with who gave it. Agents at the table are not asked; their notes say what they noticed.

To ask your own questions, or to collect the answers without names, say so in `trayful.yaml`:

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

An empty list, `questions: []`, asks nothing.

## Turns

While a playtest records, Trayful can keep track of whose turn it is, as a reminder for everyone at the table. Outside a playtest the table stays freeform.

Press **Take turns** beside **Recording** (anyone at the table can). Then:

- A chip in the toolbar says the round and whose turn it is, such as "Round 3 · Ben".
- The seat of the player whose turn it is gets a ring in their colour.
- That player gets an **End turn** button beside the chip, which passes the turn on, and starts a new round after the last player.

Turns go round the seats in their order. At a table without seats, they go round the people who were at the table when turns started.

The chip is a menu anyone can use: end the turn for someone who forgot, make it another player's turn (for a snake draft, or an extra turn), make it everyone's turn for a round played at the same time, start the next round, or stop keeping turns. Ending the playtest stops turns too.

> **Turns never stop anyone moving.** Anyone can still move any piece at any time, and changing the turn can be undone like any move.

## Read it back

**Playtests**, beside **Design** and **Play** at the top, lists every playtest of the project: when, at which table, who played, how long, on which version and the average rating.

Open one to read the answers and what happened, a line for each moment and each note. **Copy as Markdown** pastes it into your notes. If you kept turns, it shows the rounds played and, for each player, how many turns they took, how long a turn took them on average and the longest they waited for their next one: the downtime to look out for.

> **Hidden cards stay hidden.** The page shows only what everyone at the table could see, so it never names the cards in someone's hand.

### Replay

Once a playtest has ended, its timeline doubles as a replay. Click a line to see the table as it stood at that moment, and step through the game with the arrow buttons or **←** and **→** (**Home** and **End** jump to the start and the end).

The replay shows everything, with every player's hand face up below the table. It draws the cards as they were at that moment, also when you edited them during the game. Nothing you do there changes a table.

### Delete a playtest

Press the bin in its row, or **Delete** on its page. That deletes its log from the project's `playtests/` folder and cannot be undone. A playtest still recording cannot be deleted.

An agent can start, end and read playtests as well; see [Let an agent play](agents.md#recording-a-playtest).
