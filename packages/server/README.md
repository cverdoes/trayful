# @trayful/server

The local Trayful server. It serves a workspace of projects, keeps every browser looking at a table in sync (each seeing only what their player may), lets invited guests join, reloads projects when their files change, and lets agents play and author over MCP.

The code in `src/` is in folders, each importing only the ones before it: `play/` (a live table's session, its players and who may reach it), `shipped/` (the files Trayful ships besides its code), `projects/` (the workspace and every edit to project files), `mcp/` (the MCP server and its tools) and `routes/` (the HTTP and WebSocket routes). `server.ts` puts them together.

```ts
import { startServer } from '@trayful/server';

const server = await startServer({
  projectDir: 'examples', // one project folder, or a folder of projects
  project: 'harvest-moon', // which project agents start on
  table: 'table-1',
  port: 4317,
  host: '0.0.0.0', // optional: let others on the network join
});
console.log(server.url, await server.inviteLinks()); // invite links to the active table
await server.close(); // saves every open table first
```

## Workspace

`Workspace` in `projects/workspace.ts` holds the projects and their open tables:

- The root is either one project folder (with a `trayful.yaml`) or a folder whose sub-folders are projects. Projects are addressed by folder name.
- `table(project, name)` opens a table, creating it from the project and its setup if it is not saved yet. `duplicateTable`, `deleteTable` and `tables` manage the saved ones in each project's `tables/` folder. `active` is the table agents play on.
- Project folders are watched. On save, the project is reloaded and every open table switches to the new definitions (`TableSession.setProject`): changed components redraw, new ones arrive and removed ones leave, as one undoable step (`syncTable` in core). A project that no longer loads keeps its last good version, and its tables are told the problems.
- `createProject(name)` copies [`examples/starter`](../../examples/starter), as `trayful new` does through `createProjectFolder`.

`projects/authoring.ts` changes project files for agents: `upsertType`, `removeType`, `setInventory` and `addAsset`. Edits go through the YAML document API, so comments and formatting elsewhere stay. After each edit the project is reloaded; if it no longer loads, the files are put back and an `AuthoringError` lists the problems. A project still in `trayful/1` is refused (`requireCurrentFormat`) until it is migrated.

`shipped/resources.ts` finds the files Trayful ships with besides its code: the built browser app, the starter project, the JSON Schemas and the docs. A packaged Trayful keeps them in a `resources/` folder beside its bundled file; in this repository `resourceDir` falls back to where each lives in its package.

`projects/migrate.ts` rewrites a `trayful/1` project in the current format (`migrateFolder`), for `trayful migrate`, the `migrate_project` tool and `POST /api/migrate`. Libraries are written afresh, keeping their header comments; images and palette colours go to a new assets file; the manifest, inventory and setups are patched in place, keeping their comments. A project that is already current or does not load raises a `MigrateError`.

## Players and access

`play/players.ts` keeps the players of a workspace (`Players`): the host, guests and the agent player `claude`. The host is named after the account running the server, or the `hostName` the server is started with (the CLI takes it from `TRAYFUL_HOST_NAME`, which `compose.yaml` sets, since a container's account is not yours). They are stored through a `PlayerStore`; `FilePlayerStore` writes `.trayful/players.json` in the served folder, and a hosted service could keep them elsewhere behind the same interface. Each guest proves who they are with a secret in an HttpOnly cookie; only its SHA-256 fingerprint is stored. The same file keeps one invite per table (`invite(project, table)`, made on first use; `renew` replaces its token), and the tables each guest was invited to (`grant`), so a guest keeps their tables when an invite is renewed.

`play/access.ts` decides who a request is from:

- A request from this computer (a loopback address, a loopback `Host`, and no proxy headers such as `x-forwarded-for`) is the host, even without a cookie. Tunnels add proxy headers, so requests through them never count as local, and the `Host` check stops DNS rebinding. In a container (`container` in the options) the computer running it reaches the server from the container's gateway (`containerGateway` reads it from `/proc/net/route`), so that address counts as this computer too; the port must then be published on the computer's loopback only.
- Anyone else may reach only the tables they were invited to: by an invite in their invite cookie (set by `/join/<invite>`), or granted to their player when they joined. Other tables, their routes and their socket answer 403, and `/api/projects` lists only their tables (`allowed` and `allowedProject`).
- Requests that change something must come from a Trayful page: a local origin, or for guests the address they reached the server at.

`TableSession` sends every watcher their own view of the table (`viewFor` in core): other hands left out, face-down pieces under stand-in ids. Commands from a player go through `act`, which swaps stand-in ids back, refuses pieces in other players' hands, and labels the change with the player's name for the others. Watchers who have not joined yet may look but not play.

## Routes

| Route                                                     | What it serves                                                                                                                                                                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                       | The built browser app from `packages/app/dist` (503 with a hint until built)                                                                                                                                                                               |
| `/ws?project=&table=`                                     | WebSocket: send `ClientMessage`s (commands, undo, redo, reset), get table states as this player sees them, and who is playing                                                                                                                              |
| `/api/project?project=&table=`                            | Project name, assets (images and colours), components, setups, and whether it is in `trayful/1` (`legacy`), for one table                                                                                                                                  |
| `/api/table?project=&table=`                              | A table's state, as the asking player sees it                                                                                                                                                                                                              |
| `/api/projects`                                           | Every project with its tables and any problems                                                                                                                                                                                                             |
| `/api/components?project=`                                | Every component in the box, for print-and-play (host only)                                                                                                                                                                                                 |
| `POST /api/tables`, `DELETE /api/tables`                  | Create, duplicate (`from`) or delete a table (host only)                                                                                                                                                                                                   |
| `POST /api/projects`                                      | A new project (`name`) from the starter, or with nothing in it (`empty: true`) (host only)                                                                                                                                                                 |
| `/api/me`, `POST /api/me`                                 | Who this browser plays as, and whether it is the host; rename                                                                                                                                                                                              |
| `POST /api/join`                                          | Join under a name, with an invite; sets the player cookie                                                                                                                                                                                                  |
| `/join/<invite>`                                          | An invite link: adds the invite to the invite cookie and opens its table                                                                                                                                                                                   |
| `POST /api/invites`                                       | Invite links to one table (`project`, `table`), or new ones with `renew` (host only)                                                                                                                                                                       |
| `/api/library?project=`                                   | Each library file with its content hash, and the file of each type, for saving without conflicts (host only)                                                                                                                                               |
| `PUT /api/types/<id>`, `DELETE /api/types/<id>`           | Save a type from the designer (`definition`, `file`, `baseHash`; 409 when the file changed) or remove it (host only)                                                                                                                                       |
| `POST /api/types/<id>/rename`                             | Give a type a new id (`to`) in the library, inventory and setups; answers the new `id` and the library, as `/api/library` does (host only)                                                                                                                 |
| `POST /api/types/<id>/fields/<field>/rename`              | Rename a field (`to`) in the type, its faces, its inventory rows and CSV headers; answers the new `field` and the library (host only)                                                                                                                      |
| `POST /api/migrate?project=`                              | Rewrite a `trayful/1` project in the current format; answers the `files` written (host only)                                                                                                                                                               |
| `POST /api/assets/images?project=`                        | Save an image (`file`, `base64`, up to 20 MB; `rows`, `cols`) under an unused path and name it after its file; answers `{ name, file }` (host only)                                                                                                        |
| `PUT`, `DELETE /api/assets/images/<name>`                 | Name an image, or change its file and tiles (`file`, `rows`, `cols`); or take the name off (host only)                                                                                                                                                     |
| `POST /api/assets/images/<name>/rename`                   | Give an image a new name (`to`), changed on every component that shows it; answers the new name and the library, as `GET /api/library` does (host only)                                                                                                    |
| `PUT`, `DELETE /api/assets/colors/<name>`                 | Name a colour (`color`) or remove it (host only)                                                                                                                                                                                                           |
| `GET`, `PUT /api/tray/<id>`                               | One type's inventory entries (without `component`) and the CSV files they read as `{ header, rows }`; `PUT` saves both at once; a change only setups refuse answers them as `setups`, and `fromSetups: true` takes their steps that use it out (host only) |
| `GET /api/project-files?project=`                         | The YAML files the project loads, each as `{ file, kind }`, setups with their id as `setup` (host only)                                                                                                                                                    |
| `GET`, `PUT /api/project-files/text?file=`                | One of those files as text with its `baseHash`; `PUT` saves `text` whole (409 when the file changed, 400 when it breaks the project) (host only)                                                                                                           |
| `POST /api/setups/<id>/rename`, `DELETE /api/setups/<id>` | Give a setup a new display name (`to`), or delete its file, and the manifest stops naming it (host only)                                                                                                                                                   |
| `PUT /api/default-setup`                                  | Set the setup new tables start from (`setup`, or `null` for none) as `setup` in `trayful.yaml` (host only)                                                                                                                                                 |
| `POST /api/tray/<id>/csv`                                 | Copy a CSV file (`name`, `text`) into `data/` and add an entry that reads it; answers the Tray (host only)                                                                                                                                                 |
| `/mcp`                                                    | MCP over Streamable HTTP (POST), for agents on this computer only                                                                                                                                                                                          |
| `/api/health`                                             | `{ ok, project, table }` for the active table, plus `projectDir` and `root` for the host                                                                                                                                                                   |
| `/project-files/<project>/<path>`                         | Images from a project folder (other file types are refused)                                                                                                                                                                                                |

The routes live in `src/routes/`, one module per group, sharing a `RouteContext`; `guards.ts` checks origins and invites before any route runs. Without `project` and `table`, routes use the active table. Tables are saved to `tables/<name>.json` shortly after every change, through a temporary file, so a crash never leaves half a file.

The server binds to `127.0.0.1` unless told otherwise (`trayful play --share` binds `0.0.0.0`; `--tunnel` keeps `127.0.0.1` and lets `cloudflared` connect locally; `--container` binds `0.0.0.0` inside the container, without network invite links). `addShareBase(url)` adds an address, such as a tunnel's, to the invite links.

## MCP

`createMcpServer(workspace)` in `mcp/server.ts` builds the MCP server from the tool groups in `src/mcp/` (reading, play, tables, setups, authoring, resources), which share a `ToolContext`. Tools act on the active table:

- Reading: `describe_table`, `query_objects`, `snapshot`.
- Playing: `move`, `flip`, `rotate`, `stack`, `draw`, `deal`, `take`, `layout`, `shuffle`, `roll`, `set_counter`, `lock`, with drop areas such as `main-board/market/2` wherever a position goes.
- History: `undo`, `redo`, `get_history`, `reset_table`.
- Projects and tables: `list_projects`, `open_table`, `duplicate_table`, `rename_table`, `delete_table`, `create_project`, `validate_project`.
- Setups: `save_setup`, `create_setup`, `preview_setup`, `list_setups`, `read_setup`, `write_setup`, `rename_setup`, `delete_setup`, `set_default_setup`: what the designer's Project page does, plus writing a new setup from YAML and seeing what one lays out without a table.
- Authoring: `upsert_type`, `rename_type`, `remove_type`, `set_inventory` (both of these take `fromSetups` to take what they remove out of the setups too), `add_asset`, `pull_sheet` (a Google Sheet into an entry's CSV file), `render_component`, `migrate_project`.

Resources: `trayful://projects`, each table's state and PNG snapshot, each project's manifest and components, the JSON Schemas (`trayful://schema`), and the [docs](../../docs) (`trayful://docs` and `trayful://docs/<path>`, from `shipped/docs.ts`).

Agents play as player `claude`: `describe_table` and `query_objects` (`inside: "hand:claude"`) show their own hand and only counts of other hands, moves to `hand:<player>` deal into hands, and `get_history` names pieces in other hands only as hidden. Tools send the same commands as the browser, through the same session, so people see agent moves live. `undo` and `redo` take back only the agent's own moves, just as each person undoes only theirs. Each tool call changes all or nothing. `/mcp` serves it over HTTP; `trayful mcp` in the CLI serves it over stdio. Pictures (`snapshot`, `render_component`) are drawn by a browser that has the table open: the server asks over the WebSocket and the browser answers with a PNG.

Test with `pnpm vitest run packages/server` from the repo root. The tests live in `test/`, in the same folders as the code they test in `src/`.
