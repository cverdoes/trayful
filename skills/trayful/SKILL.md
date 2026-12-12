---
name: trayful
description: Build and play boardgame prototypes on a Trayful table over its MCP server. Use when asked to design cards, boards, tokens, dice, counters, tracks or decks for a game, to lay out or set up a table, or to play a round on it.
---

# Working with Trayful

Trayful is a boardgame prototyping table in the browser. A project is a folder of YAML files (components, the box contents, setups) plus images. Its MCP server, named `trayful`, lets you change those files and play on the table while people watch the same table live.

Trayful does not know any game's rules. You bring them, usually from the game's own files in this repository.

## Before you start

- **Check the connection.** If no `trayful` tools are available (only possible when this skill was installed into the repository rather than served by Trayful), ask the person to start the table (`npx trayful play <project-folder>`) and connect it once with `claude mcp add --transport http trayful http://127.0.0.1:4317/mcp`. Do not try to start it yourself in the background.
- **Find the project.** `list_projects` shows every project and table, and any problems in their files. The tools act on the active table. `open_table` switches to another one, or starts a new table under a new name; `duplicate_table`, `rename_table` and `delete_table` copy, rename and remove tables, `save_setup` writes the table as it lies into a setup new tables can start from, and `create_project` starts a project from the starter template (or empty, with `empty: true`), beside the others.
- **Read the docs you need.** `trayful://docs` lists the guides and the format reference. Read the page for the task before writing YAML, such as `trayful://docs/howto/add-a-deck.md`, `trayful://docs/reference/library.md` or `trayful://docs/reference/snapping.md`. The reference is generated from the schemas, so it is the truth when this skill and your memory disagree.
- **Old projects.** If a tool says the project is in `trayful/1`, run `migrate_project` first (after asking, since it rewrites files).

## Designing components

Work in small steps, and look at each one:

1. `upsert_type` writes one component type into the library. Calling it again with the same `id` replaces it, so send the whole definition each time.
2. `set_inventory` says how many of it are in the box, as `items` (one row per design), `each` (one per combination of values), or `from` (a CSV file). Give cards a `deck` to make them one stack on the table. `kit: true` makes it part of the player kit: one set in each player colour, with `count` copies per player.
3. `render_component` returns a picture of the type, front and back. Look at it, fix what is off (text overflowing, labels overlapping, colours), and render again. Pass `data` to try a long title or an edge case.
4. `snapshot` shows the whole table when placement matters.

Every edit is checked before it is written. A change that would break the project is refused with the file, line and column, and nothing is written. Read the error, fix the definition and send it again.

Other authoring tools: `rename_type`, `rename_field` and `rename_image` rename things everywhere they are used; `set_color` names a colour (`fill: sea`); `set_player_colors` sets the colours of the player kits; `remove_type` deletes a type once `set_inventory` has emptied it; `add_asset` writes an image or CSV file into the project; `pull_sheet` replaces a CSV file's rows with those of the Google Sheet its entry names as `sheet`.

### Rules of thumb

- **Units.** Everything is in millimetres. On a face, `[0, 0]` is the top-left corner and y grows downwards. On the table, positions are piece centres, also with y downwards. Fonts are in points. A poker card is `[63, 88]`, a die or meeple `16`, a small token `20`.
- **Behaviours are off unless written.** Cards need `flippable: true` and `stackable: true`; tokens usually also `rotates: true`. A board is a large `piece` with a `container` and none of these.
- **Ids** are lowercase letters, digits and dashes. Components get ids such as `worker.red.1`; decks become stacks named `deck:<deck>`, and the copies of a stackable component outside any deck come out of the box as one stack named `pile:<component>` (`pile:<component>:<colour>` for a kit).
- **Fields** feed `{{field}}` placeholders in labels, layers and colours. A face's own `image` takes no placeholder; use `tile: instance` to vary a tiled image per card.
- **Pieces in each player's colour** (meeples, markers, a player's own cards): set the colours once with `set_player_colors`, draw the face with `fill: '{{player}}'`, and put it in the box with `kit: true`. Ids get the colour, such as `worker.red.2`. A setup without `seats` gets one per colour, and `place: { kit: '{seat}' }` in a `for: seat` step puts each player's kit at their seat.
- **Boards and tracks** declare drop areas under `container`: `grid` for regular spots, `points` for a track that bends, `area` for a free space. `mode: group` lets several markers share a spot; `row` lines cards up; `bag` hides what goes in. Name a spot `board/area/3` and a whole area `board/area`.
- **Score sheets** for roll-and-write games are pieces whose spots have `mode: stamp` (boxes to tick with a stamp it `accepts`) or `mode: text` (boxes to write in). Stamps are components with `is: stamp` and only a `face`; they are never put in the inventory, since any number can be pressed.
- **Setups** (`setups/*.yaml`) are how a new table starts; see [Setups](#setups) below.
- **Taking things out of the box** that a setup still uses, such as a deck it deals from, is refused and names the setups. Ask the person, then call `set_inventory` (or `remove_type`) again with `fromSetups: true` to take those steps out of the setups in the same change.
- **Rules and player aids** are Markdown files in `rules/`, which players read in a panel beside the table. `write_rules` starts one from its `#` heading or replaces one (`file`), and `delete_rules` deletes one. Raw HTML shows as text, and images only come from the project folder (see `trayful://docs/reference/rules.md`).
- **The rest of the manifest** (`trayful.yaml`) has no tools. Edit it as a file when the project folder is in your workspace, then run `validate_project`, or tell the person what to add.

### Setups

A setup is a list of `steps` run in order on an empty table: `place` a component, a deck (`{ deck: events }`) or a kit `at` a position or drop area, `deal` from a deck to drop areas or hands, and `shuffle` a deck. `players` and `seats` make it take a player count, and `for: seat` repeats a step for each seat in play with `{seat}` in its text. Read `trayful://docs/reference/setup.md` and `trayful://docs/howto/write-a-setup.md` before writing one.

1. `list_setups` shows the setups, the players each is for, and the default; `read_setup` gives one as YAML. Start from one that is close.
2. `create_setup` writes a new one from YAML; `write_setup` replaces one. Both are checked like every edit: a setup that would not load, such as one with a step that names a missing component, is refused with the line, and nothing is written.
3. `preview_setup` shows what it lays out, for `players`, without touching any table: surfaces and seats, every piece and pile, drop areas and what each seat hand gets. Check every player count it is for, and fix what lands in the wrong place.
4. `set_default_setup` makes new tables start from it; `rename_setup` and `delete_setup` tidy up. To write down a table as people laid it out, use `save_setup` instead.

### Images

- `add_asset` takes SVG or CSV as `text`, any image as `base64`, or the path of an image on the computer Trayful runs on as `from` (absolute, or relative to the folder Trayful was started in; only files inside that folder). Give it a `name` to use the image on faces, and `rows` and `cols` to cut a sheet into tiles (numbered from 0, left to right, then down).
- Prefer `from` to `base64`: a base64 image costs a lot of context, and a request is limited to 20 MB. `from` is refused for an agent on another computer, such as on a Trayful hosted on a server. When the project folder is in your workspace, you can also copy the file into its `assets/` folder with your own file tools instead, name it in `assets.yaml` (`creatures: { file: assets/creatures.png, rows: 3, cols: 4 }`), and run `validate_project`. Open tables pick up the file at once.
- Prefer SVG with a `viewBox` in millimetres for boards you draw yourself, such as `viewBox="0 0 600 400"`, so the drawing lines up with the drop areas. Trayful does not draw the spots; put them in the artwork.

See [recipes.md](recipes.md) for worked examples: a deck from a tiled image, a score track, a board with drop areas, a roll-and-write score sheet, and a deck from a spreadsheet.

## Playing

1. If the project has rules, read them first with `read_rules` and play by them; Trayful enforces none. Then start with `describe_table`. It lists every pile and piece with its position, every drop area with its free spots, your hand and how many cards the others hold. `query_objects` gives the same as JSON, filtered by type, field values, region or what is inside a stack.
2. Move with `move`, `draw`, `deal`, `take`, `stack`, `flip`, `rotate`, `roll`, `set_counter`, `shuffle`, `layout` and `lock`. Aim at spots by name rather than coordinates when the board has them. On score sheets, `mark` presses a stamp onto a stamp spot or writes text on a text spot (`at: sheet.1/boxes/4`), and `erase` clears one; `describe_table` lists what each spot holds.
3. A table may have surfaces besides the Centre, such as one per player: separate play spaces with their own positions, shown side by side. Everyone sees them all; hands stay the only private place. `describe_table` lists them and says which surface each object lies on (pass `surface` to describe just one). Give `move`, `draw`, `deal` and `take` a `surface` with a position, or `to: surface:<id>` for free room there; a drop area already says where. `add_surface`, `edit_surface` and `remove_surface` change them, and `sit` seats a player at a seat surface. `color` (a project colour name or CSS colour) tints a surface's tile and chip. `snapshot { surface }` pictures one surface (default: the Centre). A setup can list `surfaces` and put things there with a step's `surface`.
4. While a playtest records, a table can keep turns, as a reminder of whose turn it is and the round; they never stop anyone moving, and ending the playtest stops them. `describe_table` says whose turn it is. `start_playtest` with `turns: true`, or `set_turn` during one, starts keeping them (or says whose turn it is, makes it `everyone`'s, sets the `round`, or `stop`s), going round the seats in order, or `order` while nobody sits. When you are done with your turn, `end_turn` passes it on; `wait_for_events` with `until: my-turn` waits until it comes round again. Never skip someone else's turn on your own.
5. `reset_table` starts over from the setup the table was made from, and can be undone. `get_history` shows what people did since you last looked.
6. To run the game or teach it, ask players with `prompt`, shown in a panel above their hand: a `message` they dismiss, a `confirm` (yes or no), a `choice` of options, a `pick` of pieces they click (`candidates`, on the table or in their own hand), a `place` they click (drop areas or spots), or a `number` or `text` they type. `to` takes player ids or `everyone`; `until: first` closes on the first answer; `expires` closes it after some seconds. For a tutorial step, `anchor` shows the prompt as a bubble next to a piece or place, and `highlight` makes others glow. Follow the table with `wait_for_events`, which returns as soon as someone moves, undoes, answers or comes and goes; pass its `next` back as `since` each time. `list_prompts` shows what is still unanswered, and `cancel_prompt` withdraws a question. Open prompts survive a restart.

7. To record a playtest, `start_playtest` at the active table and `end_playtest` when the session is over. The log keeps every change, who came and went, and which version of the components was played, also when the files change mid-game. While one runs, `add_note` writes down what you notice, such as a rule that confused someone, about the pieces you name. Ending it asks the people who played the project's `playtest.questions` (three by default); their answers come in later and `read_playtest` returns them under `questions`. `list_playtests` and `read_playtest` read logs back, such as to compare how two versions played or their ratings, and `read_playtest` with `at` gives a finished playtest's table at a step (each timeline entry has its `step`); ask the person before starting one, since everyone at the table is recorded.

Play fair:

- Before you play, say who you are with `join_table`: the name people will see on your moves, such as your own, and a free `seat` to claim if the game has seats. Trayful makes you a player with an id from that name; your hand is `hand:<your id>`. Coming back under the same name gives you your hand and seat back, and another agent joining under another name is another player. Deal to someone with `hand:<player>`. You never see other players' hands.
- Face-down cards and pile order stay hidden unless you pass `reveal: true`. That is peeking: use it only when the rules or the person allow it.
- `undo` and `redo` touch only your own changes. People undo theirs. Do not undo someone else's move to fix a mistake; say what happened instead.

## Things that trip agents up

- `render_component` and `snapshot` need the table open in a browser, since the browser draws the picture. If they fail, ask the person to open the table's URL.
- New components appear on open tables below everything else, not in the setup's places. Use `reset_table` to see the setup lay them out, after asking, since it starts the table over.
- A drop area's coordinates are relative to its board's top-left corner, not the board's centre.
- Positions belong to a surface: `[0, 0]` on `red` is not `[0, 0]` on the Centre. A position without `surface` is on the Centre for `draw`, `deal` and `take`, and on the object's own surface for `move`.
- `move` with a position puts the _centre_ of the piece there.
- Inventory rows may only set fields the type declares under `fields` (labels' fields count too), plus `tile`, `count` and `id`. Declare a field before filling it.
- A drop area's `accepts`, and `stackable.with`, may only name types that exist. Add the pieces before the board that takes them.
- Every CSV row needs every column of the header, even if a value is empty.
- Player ids are names in lowercase with dashes (`hand:sam`). `describe_table` lists everyone who has been at the table under Players; someone who never opened it is not there yet.
- A `pile` spot only takes stackable pieces that may share a stack; markers that share a space want `mode: group`.
- A face's own `image` names an image in `assets.yaml`, never a path. Image fields and image layers also take a file path, and a misspelt path there shows as an empty box, not an error.
