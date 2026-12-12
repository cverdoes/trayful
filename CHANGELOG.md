# Changelog

What changed in each version of the `trayful` npm package. The Release workflow uses the section for a version as the notes of its GitHub release.

## 0.7.0

### Designing components

- **Variants.** The designer's panel has a **Design | Variants** switch. **Variants** gathers what changes between a component's copies: a picture of each variant in the box (click one to see it on the canvas), its data fields, the fields its faces imply, and its player kit. **Design** keeps only how the component looks, and marks each value that changes between variants as **Varies**, or **Varies by player**. What used to be called a design of a component is now a variant, and the **Tray** page is now called **Inventory**. See [Design components](docs/howto/design-components.md#variants-what-changes-from-card-to-card).
- **A simpler Inventory page.** An entry's deck and copies show only where they matter: a component with no fields has a plain number of copies in the box, and with fields each row gives its copies in the grid's copies column. The deck's name shows when a component has more than one set.
- **Four kinds of data field:** **Text**, **Colour**, **Image** and **Choice list**. Fields of the older kinds `int`, `number` and `bool` keep working, and show as **Whole number**, **Number** or **Yes or no** until changed. **Add field** now adds a field that is not required, so a component whose cards are already in the inventory can still be saved.
- **Text is a layer.** The **Labels** page is gone: text is a text layer on the **Drawing** page, beside shapes and pictures, and **Insert a field** adds a `{{field}}` to it. Files with `labels` still work, and **Make labels text layers** rewrites them so they look the same.
- **Cards from Google Sheets.** An inventory entry that reads a CSV file can name the Google Sheet it comes from. **Pull from sheet** on the Inventory page, or the `pull_sheet` tool for agents, replaces the file's rows with the sheet's. The sheet must be shared so anyone with the link can view it; Trayful only reads it. See [Load cards from a spreadsheet](docs/howto/cards-from-a-spreadsheet.md#keep-the-cards-in-google-sheets).
- **Rules and player aids** are Markdown files in a project's `rules/` folder. Write them on the designer's new **Rules** page, with a live preview, and read them at the table in a **Rules** panel that stays open while you play. Harvest Moon has a rules document and a turn summary.

### At the table

- **Stackable copies come out in one pile.** The copies of a stackable component that is in no deck now start in one pile instead of lying loose on the table, one pile per player kit. A pile of round, hexagonal, triangular or meeple-shaped pieces shows the edges underneath in their own shape and colour.
- **Right-drag a pile** to move the whole pile, as Shift and the left button do. The browser's menu no longer opens over a pile.
- **A bar for piece actions.** What can be done with the selected pieces moves out of the toolbar into a bar that slides out under it while pieces are selected, with every action as a button of its own. The toolbar keeps its room for the table, whose turn it is and the players.

### Playtests

- **Keep turns.** While a playtest records, **Take turns** shows the round and whose turn it is, rings that player's seat, and gives them an **End turn** button. Turns are a reminder: they never stop anyone moving, can be undone, and stop when the playtest ends. Playtest logs record every turn, and a playtest's page shows the rounds and each player's turns.
- **End playtest…** first sums up the playtest, then lets the host **Save** it, **Discard** it or **Keep recording**.

### Agents

- **Agents say who they are.** Before playing, an agent joins the table with `join_table` under the name people will see on its moves, and can claim a free seat. Trayful no longer assumes the agent is Claude, so several agents can play at one table, each with its own hand, seat, colour and undo. Until it joins, an agent can read the table and design components, but not play. Agents over HTTP each get their own MCP session.
- New tools follow the features above: `read_rules`, `write_rules` and `delete_rules`; turns in `describe_table`, `start_playtest`, `set_turn`, `end_turn` and `wait_for_events` with `until: my-turn`; and `pull_sheet`. Finding objects by field value matches it as text, so `3` finds a cost written as `"3"`.

### Smaller changes

- `circle` is now the one round shape; `disc` and `ellipse` still load, and `trayful migrate` writes `circle` for them.
- The **Assets** page marks player colours, and lists pictures that components show straight from a file under **Used by file**, with **Name it** to add one to `assets.yaml`.
- When the designer cannot save a change, the header says **Not saved** with a **Why?** button that lists each problem and offers to undo the change.
- The user guide is split into shorter pages, with every shortcut in a table.
- Fixes: commas in a choice list's **Choices** no longer vanish as you type; the designer's **Help** menu opens below its bar; pieces moved into a free area land beside what is in the middle, not in its corner; the toolbar's right-hand buttons stay in the window when it is full.

## 0.6.0

- In the designer, the **?** beside **Basics** sits on the heading's line again instead of over the **Name** field.
- The script that starts Trayful in a container moved to `scripts/dev/docker.sh` (was `scripts/docker.sh`), as the scripts folder is now grouped by purpose.
- A short tour of the table starts the first time you open it, pointing at one part of the screen at a time: the Design | Play switch, the tables, moving pieces, the actions for a selection, your hand, the players, undo and help. Close it at any step with Esc; tick "Don't show this again", or go through to the end, and it stays away. Take it again from **More** or the help (**?**). Players you invite get it too, without the host's steps.
- The designer has a short tour of its own, the first time you open it, and a help button at the right end of its bar that opens the guide to designing components or takes the tour again.
- **The designer's Project page.** A new **Project** page lists the project's setups and its own files (`trayful.yaml`, the inventory, the assets file and the library files). Pick one to read and edit it as text; **Save** writes it once the project still loads with it, and refuses a file changed elsewhere meanwhile, offering **Reload** or **Keep mine**. A setup's menu renames it, makes it the one new tables start from (or stops that), and deletes it.
- **Setups no longer trap what they use.** Taking something out of the box in the Tray that only a setup still used, such as the starter's deck, now names that setup and offers **Take it out of that setup too**, which removes the setup's steps that use it in the same change. Other edits that a setup refuses name the setups too.
- **Start a project empty.** **New project…** in the table menu asks whether to start from the starter or with nothing in it. `trayful new --empty` and the `empty` option of the `create_project` tool do the same. The first component you make goes into the empty library file it comes with. For extensions, `Workspace.createProject` takes `{ empty: true }` too.
- **Agents can write setups and see what they lay out.** The new `create_setup` MCP tool writes a new setup from YAML, checked like every edit, so an agent no longer has to lay out a table and save it. `preview_setup` shows what a setup lays out for a number of players, without opening or changing a table, so an agent can check each player count it is for. The skill now walks agents through writing a setup.
- **Agents can work with setups.** New MCP tools do what the designer's **Project** page does with setups: `list_setups` shows them and which one new tables start from, `read_setup` and `write_setup` read and replace one as YAML, and `rename_setup`, `delete_setup` and `set_default_setup` rename, delete and choose the default. `set_inventory` and `remove_type` take `fromSetups: true` to take what it removes out of the setups that use it too, as the Tray's **Take it out of that setup too** does; without it, the refusal tells the agent so.
- Answers to agents and to the browser no longer show where Trayful keeps files on the computer it runs on. A new project is named by its folder beside the others, a project with errors by its name, and a file that cannot be read or written says only what failed, on which file, and its error code, such as `ENOENT`. `add_asset` now says its `from` is a path on the computer Trayful runs on, which may not be the agent's.
- **Memory limits for extensions.** The limits hook on `trayful/server` is also asked before a finished playtest is replayed, with the new `replay` growth and the size of its log, so a space can refuse a replay that would be too big to hold. `Workspace.closeIdleTables(idleMs)` closes the open tables nobody has watched or changed for that long, except the one agents play on, saved; they open again from their files when asked for. Nothing calls it by itself, and nothing changes without an extension.
- **Spaces for extensions: no space, no folder.** A space resolver on `trayful/server` may return `undefined` for a request that is for no space, such as an unknown subdomain, and the server answers it with a 404 before any hook or route runs. A server whose extension finds the spaces can also start with neither `projectDir` nor `repository`. Nothing changes without an extension.
- **Owner mode for extensions.** The package now exports owner mode as `trayful/owner`, with its type declarations, so an extension on `trayful/server` can use it. `ownerMode` takes one secret as before, or a function that returns the owner secret of the space a request is for, so a server of many spaces gives each its own sign-in and OAuth. A request for no space gets no sign-in. Nothing changes for `trayful play --owner`.
- Agents on your computer can give `add_asset` the path of an image as `from`, instead of sending the whole file. Trayful copies it only from inside the folder you started it in, and only an image no larger than 15 MB. Images sent as base64 can now be up to 20 MB, as in the designer.
- **The Tray's grids work more like a spreadsheet.** Pick a block of cells with Shift and the arrows, Shift-click or a drag, and copy it out; paste cells from a spreadsheet into designs typed in rows, as into a CSV file; and drag a column's edge to resize it.
- The colour picker in the designer and the Tray leads to the **Assets** page, to name a colour there.
- A git-backed Trayful whose fetch takes longer than its fetch interval no longer queues fetches up, which held back its commits.
- **Rename a table.** **Rename this table…** in the table menu gives the table a new name. Everyone at it follows it there, and its invite link and the guests let into it move along. Agents have a `rename_table` tool.
- **Delete a playtest.** On the **Playtests** page, the bin in a playtest's row, or **Delete** on its own page, deletes a finished playtest's log after you confirm.
- A card you turn over stays selected, so pressing **F** again turns it back. Before, turning a card face up or down dropped it from the selection.
- **Help in the designer.** A **?** beside the headings of the designer's sections (Basics, Behaviour, Values, Data fields, Drop areas, Player kit) says what each is for, and **Learn more** opens the matching page of the guide. Trayful now shows its documentation in the browser, at `?docs=`, from the copy that came with it, so the pages match the version you run and work offline.
- A playtest's timeline lines up each time with its line of text.
- **A calmer toolbar.** The actions for what you selected are icons, named with their keys in their tooltips; the ones used now and then (**Deal…**, **Look…**, fan or pile, lock) wait in a menu after them, and **Arrange** and **Send to** are icons too. The table's name is a quiet menu after the project's, for the host only, and on a window up to 1200 px wide the Design, Play and Playtests switch shows only its icons.
- Agents can save the table as a setup with the new `save_setup` tool, as **Save as setup…** in the **More** menu does.
- A playtest log no longer records an extra version of the components, or one that does not match its fingerprint, when a project file is saved while Trayful is reading the files.
- **Order the cards in your hand.** Drag a card onto another in your hand to move it there, or press the sort button to put cards of a kind together. The `order` command takes `hand:<player id>` for this.
- **Draw several, or from the bottom.** Hold Shift as you press **D** or **Draw** to pick how many cards, from the top or the bottom of the pile, and whether they land beside it or in your hand. Agents' `draw` tool takes `bottom` too.
- On a touch screen, hold a finger still on empty table or a board to point there for everyone, and buttons grow to 44 px so a finger can hit them.
- **Tablets.** Pinch with two fingers to zoom the table and slide two fingers to pan it, double-tap a card to flip it or a die to roll it, and hold a finger on a piece to see it large, as **Space** does with a mouse.
- **Player kits.** List the players' colours once, as `playerColors` in `trayful.yaml`, and mark an inventory entry `kit: true`: the box then holds one set of its components in each colour, `count` copies per player, with ids such as `worker.red.2`. A face drawn with `fill: '{{player}}'` takes the colour of its kit. Agents set the colours with the new `set_player_colors` tool and `kit` with `set_inventory`. In the designer, the **Player kit** section sets the colours, puts the component in the kit with how many each player gets, and **Per player** in a colour picker draws it in its player's colour; the Tray counts kit pieces per player. A setup for players without `seats` gets one seat for each player colour, `place: { kit: '{seat}' }` puts each player's kit at their seat, and a table without a setup lays each kit out on rows of its own. Harvest Moon's workers and score markers are now a player kit.
- **Edit a component's YAML in the designer.** **Edit YAML** (it was **Show YAML**) shows the component as its library file holds it, comments included, and you can now type in it. A valid change shows in the preview and inspector at once and is saved as you typed it, so comments you write there reach the file; while the text has a mistake, it is listed under the text and nothing is saved.
- **Look through a pile in private.** Select a pile and press **Look…** (or **K**) to see the whole pile, or just its top few cards, without the others seeing them. Take a card into your hand, put one on top or at the bottom, or shuffle the pile when you are done. Everyone else sees who is looking through which pile while they do.
- **Ready-made asks for agents.** The MCP server offers five more prompts, which Claude Code shows as commands: `deck-from-image`, `deck-from-csv`, `score-track`, `board` and `play-a-turn`. Each takes the few details it needs, such as the image and how many rows and columns of cards it has, and spells out the steps and the worked example to follow, ending with a picture to check the result.
- **Arrange and a soft grid.** With two or more loose pieces selected on one surface, **Arrange** in the toolbar lines them up along an edge or the middle, spaces them out evenly, or lays them out in a grid, in one step you undo at once. **Snap to a grid** in **More**, or **G**, makes pieces dropped at a free spot land on a 10 mm grid; snap spots on boards still win, and each browser remembers it.
- **Point at something.** Alt+click a spot on the table, or press **P** with the pointer over it, and everyone at the table sees a ripple there in your colour, with your name, for a moment. For remote playtests without a shared screen; it changes nothing on the table and is not recorded.
- **Recent moves.** The clock button beside undo and redo lists the last 20 moves at the table, by anyone, with the time each was made, so a player who looked away can catch up. It shows the same words as the line that says what someone just did, which never name a hidden piece.
- An image field in the Tray shows its picture beside the name, offers the project's images and the paths other designs use as you type, and takes a new picture from its button or dropped onto the cell, adding it to the project's images.
- The Tray draws the design you are editing beside its grids, both sides, and keeps it up to date as you type, so a change to a card's text or picture shows without going back to **Components**. Click into any cell of a row to see that design.
- **Save as setup…** in the **More** menu writes the table as it lies now into the project's `setups/` folder, under a name you give: every piece where it lies, the board locked as it was, decks shuffled where they lie face down, and the table's surfaces. New tables and **Start over** can then set up from it. It asks before replacing a setup of the same name. Cards in hands go back in their deck, and a pile made on the table comes back as its cards one by one.
- The line that says what someone else just did names what came up on a roll: "Bo rolled 4 and 2 (6)" instead of "Bo rolled". Dice in a hand or a bag stay quiet about it. Agents and playtest logs see the same words, one die at a time.
- **Deal…** in the toolbar deals from the selected pile into everyone's hands, one card at a time round the table, after asking how many each. On a table with seats it deals to the players sitting at them, in the order of the seats.

## 0.5.0

Projects saved with 0.4.0 open unchanged in 0.5.0, and invite links keep working. One thing a project can no longer do is name a file outside its own folder (see Security): such a file is reported as a problem and not read. If you share tables through a tunnel or a server, update: this release closes several ways past invites and the host's checks.

### Playtests

- **Playtest logs.** An agent can record a playtest at a table with `start_playtest` and `end_playtest`. Trayful writes everything that happens to `playtests/` in the project: every change, who came and went, and which version of the components was played (the `version` label, a fingerprint of the project files, and the commit on a git-backed Trayful), including edits made during the game. A playtest still running goes on after a restart. `list_playtests` and `read_playtest` read the logs back. On a git-backed Trayful, a log is committed once its playtest ends.
- **Playtests in the app.** **Start playtest** in the table's **More** menu records a playtest from the browser, and everyone at the table sees **Recording** in the toolbar while it runs; the host ends it from there. A third mode, **Playtests**, beside **Design** and **Play**, lists the project's playtests (when, which table, who played, how long and on which version) and shows what happened in each, a line for each moment, with **Copy as Markdown**.
- **Notes during a playtest.** While a playtest is recorded, anyone at the table presses **N** or the note button beside **Recording** to write down what they noticed, about the pieces they have selected. Notes go into the log after the latest move; the host sees how many there are on the chip and reads them on the Playtests page, and agents add them with `add_note`. When a second person joins a table that is not recording, the host is offered to start a playtest.
- **Questions at the end of a playtest.** Ending a playtest asks everyone who played three questions, as prompts at the table: how much they enjoyed it (1 to 5), whether anything was confusing, and what they would change first. They stay open, so a tester who left answers later, even after a restart. Answers go into the log with who gave them, and the Playtests page shows them with the average rating. `playtest.questions` in `trayful.yaml` asks your own (ratings, choices or words), and `playtest.anonymous: true` leaves the names out.
- **Replay a playtest step by step.** On the Playtests page, a playtest that has ended replays beside its timeline: click a line to see the table at that moment, and step with the buttons or the arrow keys. The replay shows every hand and draws the components as they were at each step. `read_playtest` takes `at` to give the table at a step.

### Player counts and setups

- **One setup for any number of players.** A setup can say how many players it is for (`players: { min: 2, max: 4 }`) and list a seat for each (`seats`). Steps with `for: seat` run once for each seat in play, with `{seat}` and `{n}` standing for the seat, and `for: other-seats` for each seat not in play. `count`, `at` and a deal's `to` can give a value for each player count, and `players: [3, 4]` runs a step only with those counts. Pick the count with `--players 3`, or `players` on the `open_table` and `reset_table` MCP tools; **Start over** keeps the count and players stay in the seats they took. `trayful validate` checks a setup for every count it is for.
- **Setups deal into hands.** In a step for each seat, `deal: { from: actions, to: hand, count: 3 }` deals three cards into each seat's hand, one at a time round the table. Before anyone sits there, the cards wait at the seat, hidden from everyone, and its chip says how many; whoever sits down picks them up. **Start over** deals straight into the hands of the players already seated.
- **New table** and **Start over** ask how many players to set up for, with a setup that takes a count. When the players sitting at a table are a different number from the one it was set up for, **Set up for the 3 players here** in the **More** menu sets it up again for them, keeping their seats, and the host is offered it in the toolbar while nothing but sitting down has happened.
- A table remembers the setup it was made from, so **Start over** sets it up the same way again, even when it was not the project's default. **New table** asks which setup to start from.
- The examples show the new setups: Harvest Moon's `2-player-farms` gives each player a seat with their own farm and two action cards waiting in their hand, and Six Rows' new `any-count` setup is for one or two players, with the spare sheet in a box. The `deal` example under Player areas in Write a setup is now written the way a setup takes it.

### Print and export

- **Print and play** is now **Print and export** in the **More** menu, with choices for what to print and how. Print on A4, Letter, A3, Tabloid or a custom size, in portrait, landscape or whichever fits more. Pick the margin (now 6 mm by default, which fits nine poker cards on Letter as well as on A4). Print every copy or one of each design, fronts and backs or one side only, and tick the components or designs to print, with a search to find them. Components of the same size sit in a grid with no gap, so neighbours share one cut. With both sides, each sheet of fronts is followed by its backs, for a printer that prints on both sides, on the long or the short edge. The choices are kept in the page's address, so a link opens the page ready to print, and the browser remembers them for each project.
- The print page can add **bleed**: each component's picture runs on past its cut by as many millimetres as you choose (3 mm or ⅛ in is usual), so a cut a little off shows no white edge. Rectangles carry on their edges as a mirror image, with square corners to round off when cutting; other shapes get a larger copy of themselves behind. **Cut guides** can be the dashed outline, **crop marks** in the margins in line with every cut, or nothing; with bleed, crop marks replace the outline. Printed components no longer have a drop shadow.
- **Export images…** on the print page downloads a ZIP file with a PNG picture of each side of each chosen design, at 150, 300 or 600 dpi and with the page's bleed, in a folder for each component. A component whose backs all look the same gets one `back.png`.
- **Export deck sheets…** on the print page downloads the chosen cards as Tabletop Simulator deck sheets: each deck's faces in a grid of up to 69 cards, its back or a sheet of backs, and a note of what to type into Tabletop Simulator's Custom Deck dialog. See the new guide, Export decks for Tabletop Simulator.

### Design and play

- A **Design | Play** switch, next to the project's name at the top of both the table and the designer, replaces **Design components** in the **More** menu, for going back and forth between adjusting components and playing with them. Switching keeps the table as you left it and the designer on the component you were editing, without reloading the page; the browser's Back button switches back. The **M** key switches too, except while typing into a box. With a piece selected, **Design** opens its component, and **Try it on the table** goes back with that component's pieces selected. A change made just before switching is saved first.

### Sharing tables

- **`--tunnel tailscale`** serves the table through Tailscale Funnel, at the same address every time, so an invite link keeps working from one session to the next. **`--tunnel cloudflare`** runs a named Cloudflare tunnel on your own domain, with its token in `TRAYFUL_TUNNEL_TOKEN` and its address in `--public-url`. With a public address, Trayful checks at start that requests through it do not arrive as if from your computer, which would make everyone with a link the host.
- **Playtesters who come back keep their hand.** A guest whose browser Trayful does not know, such as after a quick tunnel's address changed, picks who they are on the join screen from the players of that table who are away, and the host confirms it at the table. They get that player back with their seat and hand, instead of joining as a second player whose cards are out of reach. Next to an away player's name, the host can copy a one-time link that brings them back on any browser, or put their hand on the table, face down.

### Agents

- Trayful's MCP server serves the agent skill as `skill://trayful/SKILL.md` and its recipes, using the skills over MCP extension (`io.modelcontextprotocol/skills`). Agents that support it get the skill as soon as they connect, always in the version of the Trayful they talk to. Other agents can read the same files as resources, and the server instructions point to them. `trayful skill` still copies the skill into a repository for agents that need it there.

### Security

- Security: an invite now really is for one table. Spelling an address another way, such as `/w%73` for the table's connection, got past the checks, so anyone with the address could watch a table and see project images without an invite, and a guest could open, play and create other tables. Update if you share tables through a tunnel or a server.
- Every file a project names, such as a CSV file in the inventory, a library or an image, must be inside the project folder. A path with `..`, an absolute path, or a symbolic link that leads out is now a problem the project reports, and the file is not read. A downloaded kit or a shared repository can no longer pull files from elsewhere on the computer onto the table.
- Security: only the host's own browser draws the pictures an agent asks for with `snapshot` and `render_component`. Guests no longer see those requests, and a picture a guest sends back never reaches the agent. An agent at a table only guests have open is told to open the table in the host's browser.
- Security: a page on this computer counts as Trayful's own, and as the host, only when it comes from Trayful's own address, port included. Before, a page any other program served on `localhost`, such as a development server, could play the table as the host and sync its repository.
- Security: limits on what guests can do to the computer that serves the table. A guest, spectator or engine can send at most 256 KB in one message over the table's connection, and nobody more than 16 MB; before, anyone could send 100 MB at once. Only the host makes a new table by opening one, so an invite to a table that was deleted no longer brings it back. Through a tunnel, an engine the host turned away waits before knocking again by its own address, so it no longer holds up every other engine.
- Security: on a git-backed Trayful, the token in `TRAYFUL_GIT_TOKEN` goes only to the server of the connected repository, never to another server the repository redirects to. In owner mode, everyone without a way in is asked to sign in however the table's address is spelled, such as `/index.html`.
- Security: `ws`, which carries the table's connection, is updated to 8.23.1 for advisory GHSA-37g9-w4hg-h9qr.

### Fixes

- Buttons side by side line up: the main action, such as **Print**, **Join** or **Sync now**, is as tall as the buttons beside it, and stands out by its colour.
- Building Trayful from source, such as the Docker image with `scripts/docker.sh`, no longer runs out of memory. The type declarations of `trayful/server` declare each type once.

## 0.4.0

Projects saved with 0.3.0 open unchanged in 0.4.0, and invite links keep working. What changes is how Trayful is started: it always serves a folder of projects, so `trayful play my-game` also lists the games beside `my-game`, and the first time it serves a folder that holds other files too, it asks before going on (see below).

### Always a folder of projects

- Trayful always serves a folder of projects. `trayful play my-game` still works: it serves the folder `my-game` is in and opens `my-game` first, so the table menu also lists the games beside it.
- **New project…** in the table menu (and the `create_project` MCP tool) starts a new game from the starter template, beside the others, however Trayful was started. On a git repository, it is committed and pushed like any other change.
- The players who joined are kept in `.trayful/` in the folder of projects, which leaves itself out of git. Started on a project folder that has `.trayful/players.json` from 0.3.0, Trayful moves the file there, so invite links keep working.
- The first time Trayful serves a folder that holds other files too, such as the home folder, it asks before going on. `--yes` answers for it; `trayful new` marks the folder it puts the project in, so playing it needs no answer.
- A project folder added to the folder of projects while Trayful runs shows up in the table menu.

### Host your own

- Owner mode, for a Trayful on a server of your own: `trayful play --owner` takes an owner secret from `TRAYFUL_OWNER_SECRET`. Whoever signs in with it is the host from anywhere, and agents such as claude.ai connectors reach MCP through OAuth, or with the secret as a bearer token. Without `--owner`, nothing changes.
- `--public-url` makes invite links under the server's own address.
- `compose.owner.yaml` runs Trayful with Caddy in front for HTTPS. See the new guide, `docs/howto/host-your-own.md`.

### Work on a git repository

- `trayful play --data <folder>` works on a git repository instead of a folder on the server: Trayful keeps a clone in `<folder>`, and commits, pulls and pushes. `--repo`, `--branch` and `--path` say which repository, branch and folder of projects (a project's own folder works too); without them Trayful starts with no project and waits for one. Only the project folders are checked out.
- New MCP tools: `connect_repository`, `sync_repository`, `repository_status` and `resolve_conflict`. A sync never leaves a half-merged file in the project: when both sides changed the same lines, Trayful's side goes to a `trayful/conflict-…` branch.
- Trayful syncs by itself: it commits 30 seconds after the files change, fetches every 2 minutes and pushes at most every 5. Commit messages say who changed what, such as `Trayful: upsert_type (agent); Tray (Claes)`. A push webhook (`/api/repository/hook`, signed with `TRAYFUL_GIT_WEBHOOK_SECRET`) makes it take in a push at once.
- In the browser, the host connects a repository on the first page, sees the branch and how it stands in the toolbar, syncs from there, and settles a conflict from a banner.
- Branches for experiments: `create_branch`, `switch_branch` and `list_branches`, or **New branch…** and **Switch branch…** in the toolbar. `snapshot_tables` (**Commit the tables**) commits and pushes the saved tables, which syncs leave out.
- The token for HTTPS repositories comes from `TRAYFUL_GIT_TOKEN` or `TRAYFUL_GIT_TOKEN_FILE`, and is never written to disk. `compose.git.yaml` runs it on a server. See the new guide, `docs/howto/git-backed.md`.

### Extensions

- `trayful/server` is a new entry point of the npm package, for extensions in code of your own: `startServer` takes `extensions`, which can decide who counts as the host (`access`), which folder of projects a request is for (`spaces`) and how far each may grow (`limits`). Owner mode is now one such extension. Its types come with it, and `packages/server/public-api.md` in the repository lists all it exports. The types it takes from Fastify and zod need those packages installed; the package lists them as optional peer dependencies, at the versions it bundles. While Trayful is at 0.x, a minor version may change it.

### Designer

- A rectangle or cube shape layer takes `corner` for rounded corners, shown as **Corner (mm)** on the Drawing page. **Radius** only shows for the shapes it applies to (circles, discs, hexes and triangles), and the selection outline, resizing and rotating no longer measure a rectangle by a radius it ignores.
- Changing a layer's shape, or setting or clearing its radius, keeps it where it was.

### Docs

- The user guide is in `docs/guide/`, which ships with the npm package so agents can read it, and the README is a short start. The documentation site at https://cverdoes.github.io/trayful/ has a landing page with the user guide, HOWTO guides and format reference on one side and the contributors' pages on the other.

### Docker

- Each release is also published as a Docker image, `ghcr.io/cverdoes/trayful`, for amd64 and arm64: `docker run --rm -it --init -p 127.0.0.1:4317:4317 ghcr.io/cverdoes/trayful` plays the examples, and `-v ~/games:/projects --user "$(id -u):$(id -g)"` plays your own. It has git and runs as a non-root user. See `docs/guide/docker.md`.
- `compose.owner.yaml` runs the published image (`TRAYFUL_IMAGE`, `latest` by default), so a server of your own needs only the compose files and a `.env` file, not a clone of the repository.
- The image now runs the same bundle as the npm package, so `trayful new` and **New project** work in a container, and `trayful --version` says which version it is.

## 0.3.0

Projects and tables saved with 0.2.0 open unchanged in 0.3.0. A table that uses the new surfaces does not open in 0.2.0 or older.

### Agents that run the game

- An agent can ask players things: the `prompt` MCP tool shows some players a message, a yes/no question or a choice above their hand, and `cancel_prompt` and `list_prompts` withdraw it and read the answers. Only the players asked see a prompt.
- Prompts can also ask a player to pick pieces (`pick`) or places (`place`) on the table, which glow gold, or to give a number or a short text. `anchor` shows a prompt as a bubble beside a piece or place and `highlight` makes other pieces glow. `to: 'everyone'`, `until: 'first'` and `expires` say who answers and for how long.
- A prompt never names a piece that one of its players can't see; face-down candidates show under a stand-in id. Open prompts are kept in `tables/<name>.prompts.json` beside the table, so a restart keeps them; the file goes away once none are open.
- `wait_for_events` follows the table: moves (in the words people see), undo and redo, answers, prompts closing, and players coming and going. `describe_table` now lists the players at the table and their ids.
- A new MCP prompt, `run-game` (`/trayful:run-game` in Claude Code), starts an agent off as referee or tutor.
- An engine, a program that runs a game from outside the table, knocks to join, and the host answers **Allow**, **Allow with full view** or **Deny**. Engines show as "(engine)" in the players list, and the host can send one away. See the new guide, `docs/howto/game-engine.md`.
- The package now ships a typed client for engines written in JavaScript or TypeScript: `import { knock, TableConnection } from 'trayful/engine'`. It needs only Node 22's built-in `fetch` and `WebSocket`.
- New example: `examples/referee`, a referee for Harvest Moon written with `trayful/engine`.

### Surfaces

- A table can have surfaces besides the Centre: separate play spaces with their own positions, such as one per player. Everyone sees every surface. Tables that never use them work as before.
- Commands and MCP tools: `move`, `draw`, `deal` and `take` take a `surface`, and `surface:<id>` as a target finds free room there; `add_surface`, `edit_surface`, `remove_surface` and `sit` manage them. `describe_table` and `query_objects` can look at one surface.
- In the browser, each surface is a tile with its own pan and zoom, the Centre the largest. Chips under the toolbar switch tiles on and off, a view menu picks all surfaces, yours and the Centre, or the Centre only, and a tile can be focused on its own (number keys, `Esc` to go back). Each viewer's choice is kept in their browser per table, and a hidden surface's chip pulses when someone else changes it.
- Pieces move between surfaces by dragging from tile to tile, by dropping them on a chip, or with "Send to…" on the toolbar. The chip row adds, renames and removes surfaces, makes them seats, and lets a player sit down or stand up.
- Setups can list surfaces under `surfaces`, and `place` and `deal` steps take a `surface`, or `surface:<id>` as a target. Start over keeps players in their seats.
- The `snapshot` MCP tool takes a `surface` to picture one surface.
- A surface can have a colour, a project colour name or a CSS colour, that tints its tile frame and chip. Set it in a setup, with `add_surface` or `edit_surface`, or from the chip's menu.
- A setup's `place` takes the start of components' ids up to a dot, so `worker.red` places every red worker.
- Harvest Moon has a `2-player-farms` setup with a coloured farm for each player.

### Following other players' moves

- When someone else, a person or an agent, moves a piece, it slides from where it was to where it lands instead of jumping there, a flipped piece turns over, and a card drawn from a pile slides out of it. Cards that come out of a hidden hand fade in where they land.
- Whatever someone else changed gets a ring in their colour for a couple of seconds.
- Agents are paced while people watch: each MCP tool that changes the table answers once its change has played out on their tables, so a quick run of agent moves shows one at a time. `trayful play --no-pace` (and `trayful mcp --no-pace`) answers straight away.
- Reduced motion keeps the rings but skips the sliding.

### On the table

- A piece dragged from one surface tile to another stays visible the whole way, at the zoom of the tile under the pointer, instead of being cut off at the tile's edge.
- Round pieces such as meeples, discs and hexes are shaded from light to dark so they read as solid pieces, and the felt has a fine grain and a soft vignette.
- Images on the table are drawn from copies painted at the size they are shown, so zooming, panning and dragging stay smooth with detailed SVG art. Zoomed in on a high-resolution screen, Harvest Moon redraws about four times faster.
- Harvest Moon is redrawn: a framed board with field plots, a barn and a score track, art on every card, a new card back, ivory dice and a gold coin counter, in Trayful's palette.

### Designer

- The Tray's editors are spreadsheets: a CSV file, one design and designs in rows are each one ruled grid with numbered rows and columns as wide as their text. The arrow keys, `Enter` and `Shift+Enter` move between cells. A field with choices is a drop-down in its cell, in a CSV file too. Buttons to remove a row or column show when it is hovered or focused.
- Cells copied from a spreadsheet paste across several cells of a CSV file, adding rows as needed.
- The Tray adds typed designs with one **Designs** button, in place of "One design" and "Designs in rows": an entry starts with one design and takes more rows. **Move to CSV** and **Move to inventory** change where an entry keeps its designs.
- A component's kind is shown in Basics and changed with **Change…**, which opens a dialog describing the five kinds, in place of a row of five buttons. Labels and layers are added with **+ Add label** and a **+ Add layer** menu, and each drop area has a × to remove it.
- Every colour control is one button showing the colour, which opens a small picker with the project's colours, none and transparent, the component's fields as `{{field}}`, and a box for any other value. Colour cells in the Tray use it too.
- Labels, drawing and drop areas each have their own page in the inspector, opened from a row on the main page that counts them and names them. **‹ Back** or `Esc` returns to the main page; clicking a label, a layer or a drop area on the canvas opens its page. The label editor is shorter, with related settings sharing a row.

### A new look

The whole app is drawn in Trayful's own colours, typeface and icons; the grey look is gone.

- The Tray has a designed layout in Trayful's own colours and typeface. Its header names the component and how many are in the box, with undo, redo and the save status beside one **Add** menu. Each entry is a card that says what it makes, with **Deck** and **Copies of each** as labelled fields and a **⋯** menu that holds **Move to CSV**, **Move to inventory** and **Remove**. An empty Tray says what to do.
- The whole designer is in the same colours and typeface. The Components page has a header above the canvas with the component's name and file, the sample design, the save status, and undo and redo as icon buttons. The inspector's sections, the layer list and the mode tabs use the same icons and controls as the Tray.
- The Assets page has the same header as the other designer pages, with **Add images** as its main action; pictures can be dropped anywhere on the page. Each image is a card with its rows and columns as fields and **Rename** and **Remove** in a **⋯** menu. Colours are rows with the colour's value beside its name.
- Questions are asked in Trayful's own dialogs in place of the browser's boxes: renaming a component, an image or a surface, naming a new table or surface, and confirming a delete, a removal or starting a table over. A dialog that removes something starts with the focus on **Cancel**. **New component**, **Add a drop area**, **Invite players** and the help share the same dialog, which holds the focus while it is open and closes on `Esc`, its cross or a click outside.
- The table's toolbar and surface chips are in Trayful's colours and typeface. Undo, redo, fit, help and **More** are icon buttons; the actions on the selected pieces have icons, with rotating and the counter's − and + as icons alone. **More**, **Send to** and each chip's menu are the same menus as in the designer, and the connection shows as a coloured dot.
- Everything over the table is in the same colours: the hand and its bubble, prompts and their buttons, the stamp and group pickers, the names on surface tiles, and the join and closed screens. What another player or an agent did, an error, and errors in the project files show as notices with an icon and a coloured stripe.
- In the component list, the number in the box is a badge, **New component** is at the top, and **Duplicate** and **Delete** are in a **⋯** menu on the selected component.
- The print-and-play page has the same header as the designer pages, with **Print** as its main action.
- An invite link that no longer works opens a page in Trayful's look that says the link has expired, in place of a line of plain text.

### Fixes

- In the Tray, an edit in one field followed quickly by an edit in another field no longer undoes as one step. Only typing in the same field joins into one step.

## 0.2.0

Projects and tables saved with 0.1.0 open unchanged in 0.2.0; everything new is added on top.

### Roll-and-write games

- A new component kind, `is: stamp`, is a face you mark a sheet with. It never moves, flips or stacks and is never in the inventory.
- Two new spot modes on drop areas make score-sheet boxes: `stamp` boxes take one of the stamps they accept, `text` boxes hold written text. Click a box to mark it, right-click to erase. Marks are saved on the sheet, move with it and stay hidden when it is face down.
- Agents get `mark` and `erase` MCP tools and see marks in `describe_table`. The designer offers Stamp as a kind and stamp and text boxes as drop areas.
- New example: `examples/roll-and-write` (Six Rows).

### On the table

- Hold **Space** over a piece to see it large in the middle of the screen, from your own view, so nothing hidden shows. A board shows with everything on it. A quick tap keeps it open until Space, Esc or a click.
- Shortcut keys act on the piece under the pointer, which lights up, unless something is selected. Locked pieces never light up.
- Dice tumble when rolled, and piles riffle when shuffled. Reduced-motion settings skip both.
- Rows (`mode: row`) run on past their right end instead of overlapping, centre what they hold, and grow with it, so a drop anywhere along a row joins it. They also take a piece dropped half over them.
- Cards drawn from a stack or played from a hand into a drop area join it straight away; a card dropped onto a card in a row is inserted there.
- The hand along the bottom can be resized by dragging its top edge, and **H** shrinks it to a bubble in the lower left that still takes drops.
- A tidier toolbar: actions for the selection show only when they apply, and Design, Print, Invite and Start over moved to a More menu.
- The app has the new Trayful logo, a favicon and home-screen icons.

### Designer

- Panel sections fold, and drop areas are added from an "Add drop area" dialog.

### Agents

- `trayful skill [repo-dir]` adds a Claude Code skill for Trayful to a repository, in `.claude/skills/trayful`, so an agent working on a game in its own repository knows how to drive Trayful over MCP. See the new guide, `docs/howto/game-repository.md`.

### Fixes

- A saved table now picks up pieces added to the project's Tray while the server was stopped, when it is opened again.
- Zooming in on a busy table is much faster: piece shadows are cheaper to draw.

### Security

- body-parser is updated to 2.4.0 for advisory GHSA-27r3-jxmh-p828.

## 0.1.0

The first release on npm.
