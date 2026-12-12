# Design components in the browser

The designer lets you build components by clicking instead of writing YAML: name it, say what it is, give its face a colour, an image and text, and switch on what it can do, while a preview redraws as you go. Every change is saved to your library files, so they stay the files you would have written by hand.

## Open the designer

Open your project on a table and press **Design** in the **Design | Play** switch at the top, next to the project's name. Only the host (the person who ran `trayful play`) can design; players who joined by invite link see the table only. With a piece selected, **Design** opens its component. After the switch, **Components**, **Inventory**, **Assets** and **Project** move between how the components look, how many of each are in the box, the project's images and colours, and its setups and files.

The first time you open the designer, a short tour shows you around it; close it at any step with **Esc**. Tick **Don't show this again**, or go through to the end, and it stays away. The help button at the right end of the designer's bar opens this guide, or takes the tour again.

**Play** goes back to the table as you left it, zoom and all, and saves the change you just made first. **Try it on the table**, beside a component's name, goes back with that component's pieces selected. The **M** key switches too, either way, except while you type into a box. Switching does not reload the page, and the browser's Back button switches back.

The components page has three parts:

- **Components** on the left lists every component in the project, grouped by what it is (pieces, zones, dice and counters), with how many of each are in the box.
- The **preview** in the middle draws the component at its real proportions, front and back, on a 5 mm grid.
- The **panel** on the right builds the component up step by step, top to bottom: **Basics**, **What it is**, its **Face**, what it does, its **Back** once it has one, and its drop areas. Click a section's heading to fold it away when you are done with it; it stays folded as you move between components, until you reload the page. The **?** at the end of a section's heading says in a sentence or two what the section is for; click it to keep it open, and **Learn more** opens the page of this guide that says more, in a new tab. The pages come from the Trayful you run, so they match its version and work without the internet.

## Make a new component

Click **New component** at the top of the list, give it a name and pick what to start like: a poker or mini card, a square or hex tile, a round token, a meeple, a six-sided die, a counter, a board or a zone, each at a common size you can change. **Next** asks what it is (a piece, a zone, a die or a counter), and **Create** makes it. The component is written to the library file that already holds components that are the same kind of thing (pieces go next to your other pieces), with an id made from its name, such as `event-card`.

The selected component has a **⋯** menu in the list. **Duplicate** copies the component into the same file, which is the quickest way to make a variant. **Delete** removes it, but only once nothing in the inventory uses it; take its entries out of `inventory.yaml` first.

**Rename…** next to the id gives the component a new one everywhere the project uses it, in one save: its library file, other components' `accepts` and `stackable.with` lists, the inventory, and the setups (`place: worker` becomes `place: farmer`, and `main-board/fields` targets follow a renamed board). Tables already laid out see the renamed pieces as new ones; **Start over** lays them out again.

## What it is and what it does

**Basics** holds the component's name, id, **Size** in millimetres and description. **What it is** says what the component is: a **Piece** (cards, tiles, tokens, meeples, boards), a **Zone** (an area of the table that holds what is put on it), a **Die** or a **Counter**. Changing it drops the settings that no longer apply, such as a die's values on a piece.

Under **Behaviour**, pieces and zones switch on what they can do, each off until ticked:

- **Flippable (has a back)** gives it a back side, which a **Back** section further down designs.
- **Rotates** lets it turn on the table, by **Rotate step** degrees at a time (90 unless set).
- **Stackable** lets it pile up into stacks and decks. **Stacks with** lists other components that may share its piles, such as coins of another value: type a few letters of a stackable component's name and pick it, and click × on a chip to take it off.

Dice and counters have **Values** instead: a **Range** of whole numbers or a list of values such as `sun, rain, frost`, and whether the value **Can be rolled** or **Steps up and down**.

## Variants: what changes from card to card

A component can come in several variants: cards of one deck with different titles, say, or a worker in each player's colour. The **Design | Variants** switch at the top of the panel moves between how the component looks and what changes between its variants. **Variants** shows each variant already in the box as a picture (click one to see it on the canvas), its data fields, the fields its faces imply (a field an older label shows, an image that picks its tile, a colour per player), and its player kit. **Edit on the Inventory page** goes to where the variants are filled in. In the **Design** view, anything that changes between variants is marked **Varies** under it (or **Varies** on the **Drawing** link), and the mark opens **Variants**. A colour per player is marked **Varies by player**, and says so when the component is in no player kit and so is drawn grey.

A field is a value each variant has its own of, such as a title or a cost. Under **Data fields**, **Add field** adds one; give it a name, then pick its kind:

- **Text** for words or numbers, such as a title or a cost.
- **Colour** or **Image** for a colour or a picture per card; the Inventory grid offers a colour picker or a picture for them.
- **Choice list** for one of a fixed set of values, typed under **Choices** with commas between them, such as `spring, summer, autumn, winter`. The Inventory grid offers them in a drop-down, and **Default** picks one of them.

Use **Text** for numbers too: faces show every value as text, and a layer's `when:` hides it for an empty value, `0` or `false` whatever the field's kind. Files written by hand, or by earlier versions of Trayful, may give a field the kind `int`, `number` or `bool`; it keeps working, keeps checking that values are numbers or yes/no, and shows in the designer as **Whole number**, **Number** or **Yes or no** until you change it. In the file, a choice list is written as `enum`.

A new field starts with **Required** unticked, so the cards you already have, in the inventory or a spreadsheet, keep loading without a value for it. Tick it once every card has one. Set a **Default** for the value cards get when they leave it out.

When a change would break the project, such as a required field that some cards have no value for, it is not saved: the header says **Not saved**, and **Why?** lists each problem with the file and lines it is on. The change stays in the designer, so you can undo it or fix what is listed. Use a field on a face by writing `{{title}}` wherever a value goes; the text boxes suggest your fields as you type.

To rename a field, type its new name and press Enter. Every `{{title}}` on the faces, and any older label showing it, follows, and so do the component's inventory rows and the header of any spreadsheet they are loaded from.

## Faces, images and drawing

Under **Face**, set the outline (**Shape**, and **Corner** for a rectangle), the **Fill** and **Outline colour**. **Image** covers the face with one of the project's images (see [Images and colours](#images-and-colours) below). For an image cut into tiles, **Shows** says which part of it:

- **The whole image**.
- **One tile**: click the tile in the grid under it.
- **Each component picks its tile**, given by each entry of the inventory, as on a sheet of different hex tiles.
- **The tile of its value**, on a die or counter: a strip of six die faces shows the face it rolled.

**Fit** says how an image that is not the face's shape fills it: cropped (**cover**, the default), whole (**contain**) or stretched. The **Back** section has the same settings for the back. A field the back uses (in text, a colour or an image) is printed on the back, so every player sees it while the component lies face down; the back's fields stay hidden otherwise.

Everything drawn over the image goes on the **Drawing** page: **Add layer** adds **Text**, a **Shape** or a **Picture**. New text shows the component's first field, such as `{{title}}`, so each card shows its own; **Insert a field** under the text adds another, and you can type fixed text around it. A coloured band, a circle behind the cost or a small picture are shapes and pictures in the same list.

Later layers in the list sit on top. The arrows move a layer up or down and × removes it. Click a layer in the list or on the preview to select it and edit it under **Selected layer**: its text, font and alignment, its shape and colours, or its image file and fit, plus where it sits in millimetres, its rotation and opacity. **Show when** draws it only for cards where a template such as `{{rare}}` has a value, so one component can cover cards with and without it.

Files from earlier versions of Trayful may have **labels**: text kept apart from the layers and always drawn on top of them. They still work and are listed last on the Drawing page. **Make labels text layers** rewrites them as text layers at the end of the list, so they stay on top and look the same, and declares any field they showed that the component did not have yet.

You can also work on the preview directly. Drag a layer to move it, drag a corner of the selected one to resize it (a text's side handle sets how wide it wraps), and drag the round handle above it to turn it. While you drag, the layer snaps to the 5 mm grid, the face's edges and centre, and the edges and centres of the other layers; an orange line shows what it lined up with. Turning snaps to steps of 15°.

Drop a picture file from your computer onto a face to make it that side's image: it is saved into the project's `assets/` folder (next to any file of the same name, never over it) and named in `assets.yaml` after its file.

A colour button opens a picker: the colours named in the project's `assets.yaml`, none, transparent, a field's value (`{{field}}`), or any CSS colour, typed or picked. At its foot, **Name a colour on Assets** goes to the **Assets** page, where colours get their names.

## Images and colours

The **Assets** page lists the project's images and named colours, as `assets.yaml` holds them. Drop picture files anywhere on it, or click **Add images**, to save them into `assets/` and name them after their file (`Die faces.png` becomes `die-faces`). For a sheet of cards or tiles, or a strip of die faces, set **Rows** and **Columns**: the grid drawn over the image shows the tiles it is cut into, numbered left to right, then top to bottom, from 0. Each image has a **⋯** menu. **Rename** gives an image a new name and changes every component that shows it. **Remove** takes the name off an image; the file stays, and an image a component still uses cannot be removed.

Below them, **Used by file** lists the pictures components show straight from a file rather than by name: a path written in a layer, or one a field fills in, such as card art named in the inventory or a CSV column (`'{{art}}'`). Each card says which components show it. **Name it** adds the file to `assets.yaml` under a name, so it can be cut into tiles and picked in the designer; the components keep showing it as before.

Under **Colours**, give a colour a name with **Add colour**, change one with its picker, or remove it. Named colours appear as swatches next to every colour box.

## Drop areas for boards

Pieces and zones have a **Drop areas** section: where other pieces land when they are dropped on it. **Add drop area** and pick a grid (a field of action spaces, a row of card slots), points (a score track), an area (a supply), a stack (a discard pile), a group (a score track space several markers share), a row (a tableau that lines cards up) or a bag (pieces drawn blind). A component with drop areas is a container, so what lies in them moves with it. Spots are drawn on the face with their numbers, the way setups and agents name them, such as `main-board/fields/3`.

Select a drop area in the list or by clicking one of its spots, then drag on the board:

- A grid moves by spot 0. The handle halfway between spot 0 and its diagonal neighbour sets the spacing, and the handle just beyond the last spot adds or removes columns and rows.
- Points move one by one; while a list of points is selected, click on the board to add the next spot of the track (click outside the board, or pick something else in the inspector, to stop).
- An area moves by its top-left corner and changes size by the opposite one.

**Accepts** limits a drop area to some components, such as a worker, or to any component of a kind, such as any die, so other pieces pass over it. Pick them the same way as for **Stacks with**.

**Holds** says what the drop area does with what lands in it. Spots hold one thing each, a stack each (only the top is in reach), or a group each: separate pieces spread around the spot, any of which can be picked, like score markers sharing a space. An area keeps things where they are dropped, lines them up in a row, or is a bag that hides them until someone draws one at random. See [modes](../reference/snapping.md#modes).

## Undo

**Undo** and **Redo**, the two arrows above the canvas, step back and forth through your changes to the component, one drag or one edit at a time (typing in a box is one step). Ctrl+Z and Ctrl+Shift+Z do the same when you are not typing in a box. Undoing a change saves the component as it was.

## See it with real data

When the component has fields, **Variant** above the preview chooses whose values fill the faces, as clicking a variant's picture does: each variant of it already in the box, or stand-in values (the field's name for text, 1 for numbers, the first choice of a choice list) when there are none.

## Saving

There is no save button. A change is saved a moment after you make it, as long as the component is valid; the status above the canvas says **Saved** when it is done, next to the name of the file the component is in. While something is wrong, such as a negative corner or a field name with a space in it, the status says so, the problem is listed at the top of the inspector and next to the value that causes it, and nothing is written until it is fixed.

Only the keys you change are rewritten, so comments, blank lines and the order of everything else in the file stay as they were. **Edit YAML** shows the component as the file holds it, comments included, to check, copy or edit. What you type there changes the component as soon as it reads as a valid one, and is saved as you typed it, comments and all; while it does not, the problems are listed under the text, with their line numbers, and nothing is saved. Change a component's id with **Rename**, not here.

If the file changes while you edit (you saved it in your editor, or an agent changed the component), the designer does not overwrite it. It says the file changed and offers **Reload** to take the newer version or **Keep mine** to save yours over it. When you have no unsaved changes, it simply shows the newer version.

## Projects from an earlier Trayful

A project still in the first file format (`format: trayful/1` in its manifest) plays as it is, but the designer only offers **Update the project files**. That rewrites the files in the current format, as [`trayful migrate`](../reference/versioning.md#moving-a-project-to-trayful2) does; commit the folder or keep a copy first if you want the old files.

## Put the components in the box

The designer makes the component; the **Inventory** page says how many of it are in the box. Pick a component on the left; the page names it and says how many are in the box. **Add** opens a menu of ways to put more in:

- **One of every tile**, for a component that picks its tile from a sheet: one variant per tile, as a deck named after the component. A sheet of 24 terrain tiles becomes a deck of 24 in one click.
- **Variants**: a grid with a column per field and a row per variant, each with its own number of copies. It starts with one variant; **Row** under the grid adds another. Click a `tile` cell to pick the tile from the sheet.
- **Every combination**: values for each field, with commas between them, such as `red, green`; every combination is a variant.
- **Import a CSV file**: copies a spreadsheet into the project's `data` folder; its rows show as a grid you can edit cell by cell. The header row names the field each column fills in; **+** adds a column named after the next field without one, and **×** takes a column or row out.

Both grids work like a spreadsheet. The arrow keys and Enter move from cell to cell. Hold Shift with an arrow, Shift-click, or drag across cells to pick a block of them; **Ctrl+C** (**⌘C** on a Mac) copies the block, ready to paste into a spreadsheet app. Cells copied from a spreadsheet paste into either grid from the cell you paste in, or from the top left of the block you picked, adding rows as needed, and the paste is one step to undo. Drag the edge of a column's name to make the column wider or narrower; double-click the edge to fit it to its text again.

Each entry is a card. Its header says what it makes and how many of those are in the box, and under it are its **Deck**, which gives the pile its designs start in a name that setups can deal from, and **Copies of each**. The copies of a stackable component start as one pile on the table even without a deck, while a component's entries with decks of their own start in piles of their own. The **⋯** menu on the card holds what can be done with the entry. Where an entry keeps its designs can change later: **Move to CSV** writes typed designs to a file of their own in the `data` folder, and **Move to inventory.yaml** types a CSV file's rows into `inventory.yaml`, leaving the file in the project. **Remove** takes the entry out of the box. Every change is saved to `inventory.yaml` (and the CSV file) as you go, and the components appear on the table at once. A change that would break the project is not saved, and the page says why. When the only trouble is a setup that uses what you took out, such as the starter's setup dealing from the deck you removed, the page names the setup and offers **Take it out of that setup too**, which saves the change with the setup's steps that use it taken out. **Undo** then brings the entry back, but not those steps; the setup is on the **Project** page. **Undo** and **Redo** step through the inventory's changes, a CSV import included, the same way as in the designer.

## Pieces for each player

Meeples, markers and other pieces that every player gets a set of, in their own colour, are a [player kit](../reference/players-and-hands.md#player-kits). Set it up like this:

1. On the **Assets** page, tick **Player colour** beside each player's colour, in seat order (name more colours there first if you need them). **Player colours** below lists them in that order; the **×** beside one takes it out, and its pieces with it. **Player colours…** in the **Player kit** section of the designer's **Variants** view goes there.
2. Give the component's **Fill** (or any other colour) **Per player**, so each piece is drawn in its player's colour. The designer draws it in the first player's colour.
3. In the **Player kit** section of the designer's **Variants** view, tick **Part of the player kit**, and set **Copies per player**.

The Inventory page marks the component's entry **Player kit** and counts its pieces per player and for every player: five workers for four players read `5 per player · 20 in the box`.

You can also edit `inventory.yaml` by hand as in [Add a deck of cards](add-a-deck.md), load cards from a spreadsheet as in [Load cards from a spreadsheet](cards-from-a-spreadsheet.md), or ask an agent as in [Let an agent build components](agent-builds-components.md).

## The project's setups and files

The **Project** page lists the project's setups first, then its own files (`trayful.yaml`, `inventory.yaml`, `assets.yaml`) and its library files. Pick one to see it as text, comments and all, and edit it there. **Save** (or Ctrl+S) writes it once the project still loads with it; otherwise nothing is written and the problems are listed above the text. **Undo changes** goes back to the file as it is. If the file changed meanwhile, the page offers **Reload** or **Keep mine**, as the designer does.

The setup new tables start from is marked **Default**. The **⋯** menu on the setup shown can **Rename** it (the name people see; tables and `trayful.yaml` keep naming it by its file name), **Make it the default** or **Remove as default**, and **Delete** it. Deleting the default leaves new tables laying everything out in rows until you pick another. Save new setups from the table with **Save as setup…** in **More**.
