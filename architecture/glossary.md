---
title: Glossary
kind: concept
order: 90
summary: The words the code and these pages use, and where each lives.
---

| Word                 | Meaning                                                                                                                        | In the code                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Project              | A folder with a `trayful.yaml` manifest, its libraries, inventory, assets and setups.                                          | [[formats:ResolvedProject]], [[format:manifest]]                           |
| Workspace            | The folder of projects the server serves. Started on one project's folder, it is the folder that project is in.                | [[server:Workspace]]                                                       |
| Component type       | A kind of component: its size, its faces and the behaviours it has, such as `flippable` or `stackable`.                        | [[formats:ResolvedType]], [[format:library]]                               |
| Inventory, the box   | How many of each component there are. Each copy gets a stable id.                                                              | [[formats:ComponentSpec]], [[format:inventory]]                            |
| Tray                 | The code's name for the designer's Inventory page.                                                                             | [[app/design/tray/TrayPage.tsx]], [[server/projects/tray.ts]]              |
| Table                | One game in progress: where every piece lies. A project can have many, saved in `tables/`.                                     | [[core:TableState]], [[server:TableSession]]                               |
| Playtest             | One sitting at a table, recorded from start to end in a log in `playtests/`, with the version of the components played.        | [[server/play/playtest.ts]], [[format:playtest]]                           |
| Surface              | A separate play space on a table, with its own positions, such as a player's area. Every table has the Centre.                 | [[core/table/surfaces.ts]], [[concept:send-to-a-surface]]                  |
| Turn                 | Whose turn it is and the round, kept on a table as a reminder. It never refuses a move; see decision 10.                       | [[core/table/turns.ts]], [[command:endTurn]]                               |
| Piece                | One component on the table, in a stack, in a hand or in a bag.                                                                 | [[core:Piece]]                                                             |
| Stack                | A pile, fan or spread of pieces, such as a deck.                                                                               | [[core:Stack]], [[core:StackLayout]]                                       |
| Command              | One change to a table, such as `move` or `shuffle`.                                                                            | [[core:Command]], [[concept:drag-onto-a-row\|how one flows]]               |
| Drop area, snap spot | A place on a piece where others land: a spot, a pile, a row, a group, a free area or a bag.                                    | [[core:SnapSpot]], [[core/placement/snap.ts]], [[core/commands/settle.ts]] |
| Setup                | Steps that lay out a new table, run through the same commands as play.                                                         | [[core:createTable]], [[format:setup]]                                     |
| Hand                 | A player's private pieces, named `hand:<player>` as a target.                                                                  | [[core:handOf]], [[concept:draw-into-a-hand]]                              |
| Bag                  | A drop area whose contents nobody sees; drawing from it is random.                                                             | [[core/commands/settle.ts]], [[core:bagCounts]]                            |
| View                 | The table as one player may see it: other hands and bags counted, face-down faces hidden.                                      | [[core:TableView]], [[core:viewFor]]                                       |
| Stand-in id          | The id a hidden piece gets in a view, so its id does not give it away.                                                         | [[core:Aliases]], [[core:resolveAliases]]                                  |
| Player               | Someone at the table: the host, an invited guest, an engine, or an agent under the name it joined with.                        | [[server:Players]], [[mcp:join_table]]                                     |
| Invite               | A link that lets a guest join one table.                                                                                       | [[server:Invite]], [[concept:join-by-invite]]                              |
| Activity             | Who did what, sent with a change so others can follow along, with the motion to animate.                                       | [[core:Activity]], [[server/play/activity.ts]]                             |
| Player prompt        | A message, yes or no question or choice that an agent shows some players, answered in a panel above the hand. Not table state. | [[core:PlayerPrompt]], [[concept:ask-a-player]]                            |
| Engine               | A program the host let into a table to run the game: it follows the table and asks players over the WebSocket.                 | [[server:EngineLink]], [[concept:an-engine-knocks]]                        |
| Event feed           | The numbered list of what happens at a table, for whatever runs the game to follow.                                            | [[server:EventFeed]], [[mcp:wait_for_events]]                              |
| Locked               | A piece that stays put: it cannot be moved, turned or flipped, but pieces still drop onto it.                                  | [[command:lock]], [[concept:decisions]]                                    |
| Stamp, mark          | A roll-and-write mark pressed or written onto a sheet.                                                                         | [[command:mark]], [[core/commands/marks.ts]]                               |
| Designer             | The browser pages for editing component types, the inventory and assets.                                                       | [[app/design/Designer.tsx]], [[concept:design-a-component]]                |
