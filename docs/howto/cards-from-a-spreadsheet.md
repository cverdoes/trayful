# Load cards from a spreadsheet

When a deck has more than a handful of cards, keep their text in a CSV file. You can edit it in any spreadsheet app (Excel, Numbers, Google Sheets: export or save as CSV) and Trayful reloads it when you save.

## The CSV file

The first row names the fields of the card. Every other row is one card design. An optional `copies` column says how many of each to make (older files call it `count`, which still works). The name is reserved for copies, unless the component has a field called `copies` of its own. This is the starter's `data/cards.csv`:

<!-- example: examples/starter/data/cards.csv -->

```csv
title,text,value,copies
Explore,Draw two cards and keep one.,1,2
Build,Pay 2 to place a token.,2,2
Trade,Swap a card with another player.,1,1
Score,Gain 3 points.,3,1
```

The column names match the `card` component's fields in [`library/cards.yaml`](../../examples/starter/library/cards.yaml): `title`, `text` and `value`. Numbers are read as numbers for `int` and `number` fields, an empty cell leaves the field out (so its `default` applies), and text with commas goes in double quotes, as spreadsheet apps write it.

## Point the inventory at it

<!-- example: examples/starter/inventory.yaml -->

```yaml
- component: card
  deck: cards
  from: data/cards.csv
```

That is the whole deck: six cards in a pile called `cards`.

## Keep the cards in Google Sheets

If the cards live in a Google Sheet, give the entry the sheet's link as `sheet`, beside `from`:

```yaml
- component: card
  deck: cards
  from: data/cards.csv
  sheet: https://docs.google.com/spreadsheets/d/1AbC…/edit#gid=0
```

In the sheet, choose **Share** and set **General access** to _Anyone with the link_ can view: Trayful reads the sheet without signing in to Google. The link's `gid` picks the tab; without one, Trayful reads the first.

Then, on the Inventory page, **Pull from sheet** replaces the rows of `data/cards.csv` with the sheet's. An agent does the same with the `pull_sheet` tool. The CSV file stays the deck's source in the project: Trayful works with the last rows pulled when it is offline, and a git diff shows what a pull changed. A pull whose rows would break the project (a value that is not a number in an `int` column, say) is not written, and the page says what is wrong. While an entry names a sheet, the Inventory page shows its rows without letting you edit them, so a pull never throws away an edit: change the cards in the sheet, or clear the link to edit them there again.

Trayful only reads the sheet: nothing is written back to Google.

## Tips

- Add an `id` column to keep a card's id when you rename it. Without one, the id comes from the card's `name` or first text field, so a saved table loses track of a card whose name changes.
- You can mix sources: one entry with `items` and another with `from` can fill the same deck. Harvest Moon does this with [`data/actions.csv`](../../examples/harvest-moon/data/actions.csv).
- When the card's picture is one tile of a sheet (see [Use your own images](your-own-images.md#one-tile-per-card)), a `tile` column picks it.
- A cell that is not a valid value (text in an `int` column, a value not in an `enum`) is reported with the CSV line and the column name.
