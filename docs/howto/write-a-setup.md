# Write a setup

A setup lays out a new table for you: the board in the middle, the deck shuffled, a market dealt and the pieces ready. Setups live in `setups/`, one file each, and run in order on an empty table.

## An example

This is Harvest Moon's two-player setup, [`setups/2-player.yaml`](../../examples/harvest-moon/setups/2-player.yaml):

<!-- example: examples/harvest-moon/setups/2-player.yaml -->

```yaml
kind: setup
name: Two players
description: The board in the middle, five market cards face up and every worker ready below.
steps:
  - place: main-board
    at: [0, 0]
    lock: true
  - place: { deck: actions }
    at: [350, -130]
    shuffle: true
    face: down
  - deal: { from: actions, to: main-board/market, count: 5, face: up }
  - place: worker
    at: [-270, 240]
  - place: score-marker.red
    at: main-board/score-track/0
  - place: score-marker.green
    at: main-board/score-track/0
  - place: coins
    at: main-board/supply
  - place: d6
    at: main-board/supply
```

## The steps

- **`place`** puts something somewhere. Name a component from the library (`worker` places every worker in the box, side by side), one of them by id (`score-marker.red`), the start of their ids (`worker.red` places every red worker) or a deck (`{ deck: actions }`). Add `face`, `rot`, `lock: true` to fix it in place, or for a deck `shuffle: true`.
- **`deal`** takes cards off the top of a deck. Dealing to a drop area such as `main-board/market` fills its free spots in order; dealing to a position makes a pile there.
- **`shuffle`** shuffles a deck, e.g. `- shuffle: actions`.

`at` and `to` are either an `[x, y]` position on the table in millimetres (the centre of what is placed; y grows downwards) or a drop area, as described in [Add a board with drop areas](board-with-snap-spots.md). Anything a setup does not place is laid out in rows below the table, so nothing in the box goes missing; the copies of a stackable component that it does not place, outside any deck, go there as one pile. A step places those copies before they pile up, so `place: coin` still finds every coin.

Nothing is locked unless a step says so. Lock the board, as above, so that dragging across it pans the table instead of moving the board and everything on it; press **L** on the table to unlock it.

## Player areas

A setup can give the table [surfaces](../reference/surfaces.md) besides the Centre, such as one per player, and put things there. List them under `surfaces`, then give a step's position a `surface`, or use `surface:<id>` as its target for free room there:

```yaml
surfaces:
  - { id: red, name: Red player, seat: true, color: red }
  - { id: blue, name: Blue player, seat: true, color: '#3a6ea5' }
steps:
  - place: player-board.red
    at: [0, 0]
    surface: red
  - place: worker.red
    at: player-board.red/workers
  - deal: { from: actions, to: surface:blue, count: 3 }
```

A `color`, from the project's colours or a CSS colour, tints the surface's tile frame and chip. A drop area already says where it is, so `surface` goes only with an `[x, y]` position. Things the setup does not place are laid out below the Centre.

## Any number of players

One setup can cover every player count. Say how many players it is for under `players`, list a seat for each possible player under `seats`, and mark the steps that happen once per player with `for: seat`. In such a step, `{seat}` stands for the seat's id and `{n}` for its number in the list, from 1:

```yaml
kind: setup
name: Farms
players: { min: 2, max: 4 }
seats:
  - { id: red, name: Red farm, color: red }
  - { id: green, name: Green farm, color: green }
  - { id: blue, name: Blue farm, color: blue }
  - { id: yellow, name: Yellow farm, color: yellow }
surfaces:
  - { id: box, name: Box }
steps:
  - place: main-board
    at: [0, 0]
    lock: true
  - place: { deck: actions }
    at: [350, -130]
    shuffle: true
  - deal: { from: actions, to: main-board/market, count: { 2: 3, 3: 4, 4: 5 }, face: up }
  - for: seat
    place: worker.{seat}
    at: [0, 0]
    surface: '{seat}'
  - for: seat
    deal: { from: actions, to: hand, count: 3 }
  - for: other-seats
    place: worker.{seat}
    at: surface:box
  - place: d6
    at: main-board/supply
    players: [3, 4]
```

- A table is set up for the least number of players unless you ask for more. Only the seats in play become surfaces: the seats players already sit at, then the first free ones.
- `for: seat` repeats a step for each seat in play, and `for: other-seats` for each seat that is not, such as to put the absent players' pieces in a box.
- `count`, `at` and a deal's `to` can give a value for each player count, such as `count: { 2: 3, 3: 4, 4: 5 }`.
- `players: [3, 4]` runs a step only with those counts.
- `to: hand` in a `for: seat` step deals into each seat's hand, one card at a time round the table. Nobody needs to sit down first: the cards wait at the seat, hidden from everyone, and the seat's chip says how many. Whoever sits there picks them up, and **Start over** deals straight into the hands of the players already seated.

### Seats from the player kits

When the project lists [player colours](../reference/players-and-hands.md#player-kits), a setup with `players` or a `for` step can leave out `seats`: it gets one seat for each colour, with the colour as its id, name and tint. `place: { kit: '{seat}' }` in a `for: seat` step then puts each player's kit at their seat, every piece of it that no earlier step placed:

```yaml
kind: setup
players: { min: 2, max: 4 } # needs four player colours
steps:
  - for: seat
    place: score-marker.{seat}
    at: main-board/score-track/0
  - for: seat
    place: { kit: '{seat}' } # the rest of the kit: the workers
    at: [0, 0]
    surface: '{seat}'
```

`kit` takes a colour, or its number among the player colours from 1, so `kit: '{n}'` works with seats of your own too. Without a setup, a fresh table lays each player's kit out on rows of its own.

Two examples ship with Trayful: Harvest Moon's `2-player-farms` gives each seat a farm with its player's kit on it and deals two cards into each seat's hand, and Six Rows' `any-count` is for one or two players, with the spare sheet in a box.

**New table** and **Start over** ask how many players to set up for. Once people have sat down at a table set up for another count, **Set up for the 3 players here** in the **More** menu sets it up again for them, keeping everyone in their seat; while nothing but sitting down has happened, the host is offered the same in the toolbar.

A setup with `seats` and no `players` is for as many players as it has seats. `trayful validate` checks the setup for every count, and says which count a problem has.

## Use it

Name the setup in `trayful.yaml` to start every new table from it, or pick **Make it the default** in its menu on the designer's **Project** page, where you can also edit, rename and delete setups:

<!-- example: examples/harvest-moon/trayful.yaml -->

```yaml
setup: 2-player
```

**Start over** in the table toolbar's **More** menu sets the table up again from the files with the setup the table was made from (you can undo it), keeping players in the seats they sat at, and **New table** in the menu starts another table from whichever setup you pick. From the command line, `pnpm trayful play my-game --table test --setup 2-player` starts a new table from a setup, `--players 3` sets it up for three players, and `--setup none` lays everything out in rows instead.

Setups shuffle with the table's seed, so `--seed 7` gives the same deal every time.
