# Add meeples, dice and counters

Small pieces are components like any other: a meeple or a token is a `piece` with a shape, and dice and counters have a value. All of these are in the Harvest Moon sample's [`library/pieces.yaml`](../../examples/harvest-moon/library/pieces.yaml) and the starter's [`library/pieces.yaml`](../../examples/starter/library/pieces.yaml).

## Meeples in player colours

<!-- example: examples/harvest-moon/library/pieces.yaml -->

```yaml
- id: worker
  size: 16
  is: piece
  rotates: true
  face:
    shape: meeple
    fill: '{{player}}'
```

`shape: meeple` draws a meeple silhouette, filled with `fill`. `{{player}}` is the colour of the player whose kit the meeple is part of, so one component covers every player. A meeple has one side and does not stack, so it leaves out `flippable` and `stackable`. The player colours are listed once, in `trayful.yaml`:

<!-- example: examples/harvest-moon/trayful.yaml -->

```yaml
playerColors: [red, green]
```

In the inventory, `kit: true` makes the meeple part of the player kit, with `count` copies for each player:

<!-- example: examples/harvest-moon/inventory.yaml -->

```yaml
- component: worker
  kit: true
  count: 5
```

That is ten workers: `worker.red.1` to `worker.red.5` and `worker.green.1` to `worker.green.5`. A colour added to `playerColors` later gets five workers of its own. See [Player kits](../reference/players-and-hands.md#player-kits) for the rest.

## Tokens

<!-- example: examples/starter/library/pieces.yaml -->

```yaml
- id: token
  name: Token
  size: 20
  is: piece
  flippable: true
  rotates: true
  stackable: true
  fields:
    color: { enum: [blue, orange] }
  face:
    shape: circle
    fill: '{{color}}'
```

A token is flat: `flippable: true` gives it a plain back, like a coin, and `stackable: true` lets tokens pile up. `shape` can be `circle`, `rect`, `hex`, `triangle`, `cube` or `meeple`; a circle on a piece that is not square is an oval. To let tokens share a pile with something else, such as coins of two values, name it: `stackable: { with: [coin-5] }`.

## Dice

<!-- example: examples/harvest-moon/library/pieces.yaml -->

```yaml
- id: d6
  size: 16
  is: die
  face:
    corner: 2
    # A sheet of six tiles; a die shows the tile of its value.
    image: dice
```

`is: die` gives it a value, from 1 to 6 unless it says otherwise, and lets it roll. Without an image, a die shows its value as a large number; Harvest Moon's shows the matching tile of the six-tile `dice` image instead (see [Use your own images](your-own-images.md#a-die-that-shows-its-value)). Other dice give their `values`:

```yaml
values:
  list: [sun, rain, rain, wind, sun, frost]
```

or `range: [1, 20]` for a twenty-sided die. Double-click a die or press **R** to roll it. Rolls use the table's seeded random generator, so a table started with the same `--seed` rolls the same way.

## Counters

<!-- example: examples/harvest-moon/library/pieces.yaml -->

```yaml
- id: coins
  size: 22
  is: counter
  face:
    shape: circle
    fill: gold
    stroke: walnut
```

A counter shows a number, from 0 to 99 unless its `values` say otherwise (`values: { range: [0, 20] }`). Select it and press **+** or **−** to change it. Like any piece it can take a `face`; Harvest Moon's is a gold coin. Use one for each player's coins, a round marker or a timer.

Dice and counters differ only in how their value changes: dice `roll` and counters `step`. `values: { controls: [roll, step] }` gives one both, such as a die you may also turn to a chosen side.

## Several of one piece

`count` on an inventory entry makes copies:

<!-- example: examples/harvest-moon/inventory.yaml -->

```yaml
- component: d6
  count: 2
```
