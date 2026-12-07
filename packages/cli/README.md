# trayful (CLI)

The `trayful` command line. From the repo root:

```sh
pnpm trayful new ../my-game --name "My Game"         # a new project from the starter template
pnpm trayful play examples/harvest-moon              # open the table in your browser
pnpm trayful play examples                           # a folder of projects, switchable in the browser
pnpm trayful play examples/harvest-moon --tunnel     # with an invite link for playtesters anywhere
pnpm trayful mcp examples/harvest-moon               # MCP server on stdio, for agents
pnpm trayful validate examples/harvest-moon          # human-readable report
pnpm trayful validate examples/harvest-moon --json   # for tools and agents
pnpm trayful migrate ../old-game                     # rewrite a trayful/1 project in trayful/2
pnpm trayful skill ../my-game-repo                   # add the agent skill to a repository
```

`new <folder> [--name <name>] [--empty]` copies [`examples/starter`](../../examples/starter) into a new folder (or, with `--empty`, writes a project with no components, inventory or setups), names the game and points the editor schema hints at this checkout (or, from the npm package, at that release's schemas on jsDelivr).

`play [folder]` loads every project in a folder of projects (default: the current folder). Given one project's folder, it serves the folder that project is in and opens that project first. It starts the local server at http://127.0.0.1:4317 and opens your browser. Project files are watched, so saved changes show up on the table at once. It needs the browser app built once with `pnpm build`. Options:

| Option           | What it does                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `--project <id>` | In a folder of projects, the one to open first (default: the first that loads)                                     |
| `--table <name>` | Open or create `tables/<name>.json` (default `table-1`)                                                            |
| `--seed <n>`     | Shuffle seed for a new table                                                                                       |
| `--setup <name>` | Setup for a new table (default: the manifest's `setup`; `none` lays everything out in rows)                        |
| `--port <n>`     | Port for the server (default 4317)                                                                                 |
| `--no-open`      | Do not open a browser window                                                                                       |
| `--share`        | Listen on every network interface and print invite links to the opened table for others on your network            |
| `--tunnel`       | Open a Cloudflare quick tunnel with `cloudflared` and print an invite link to the opened table that works anywhere |
| `--container`    | Run inside a container: listen on every interface, count the computer running it as the host, and open no browser  |
| `--yes`          | Serve a folder that holds more than projects without asking; Trayful asks the first time it serves such a folder   |

`--tunnel` runs `cloudflared tunnel --url http://127.0.0.1:<port>` (from `tunnel.ts`) and reads the `https://….trycloudflare.com` address from its output; set `TRAYFUL_CLOUDFLARED` to run another program instead, as the tests do. Without `cloudflared` installed it says where to get it.

`mcp [folder]` takes the same options, apart from `--share`, `--tunnel` and `--container`. It speaks MCP on stdin and stdout, so it cannot ask about a busy folder: run `trayful play` there once, or add `--yes`. If `trayful play` already serves the same folder of projects on that port, it relays to that server; otherwise it opens the table itself, so people can watch at the printed address. Messages for people go to stderr.

`migrate <project-dir>` rewrites a project in the first file format, `trayful/1`, in the current one, `trayful/2`, and lists the files it wrote (`migrateFolder` in the server package). Libraries are written afresh, keeping the comment lines at their top; images and palette colours move to a new `assets.yaml`; inventory entries name their `component` instead of their `type`; and setup steps that place a board get `lock: true`. The manifest, inventory and setups are edited in place, so their comments stay. It exits with `1` for a project that is already current or has errors, and changes nothing then. See [Versioning](../../docs/reference/versioning.md#moving-a-project-to-trayful2).

`skill [repo-dir]` copies the agent skill from [`skills/trayful`](../../skills/trayful) into `<repo-dir>/.claude/skills/trayful/` (default: the current folder), where Claude Code finds it (`installSkill` in the server package). Running it again replaces the files Trayful ships with this version's, and leaves any other files in that folder alone. Agents that support skills over MCP don't need it: the MCP server serves the same files as `skill://trayful/...` (`registerSkills` in the server package).

`bin/trayful.js` runs the CLI from source without `pnpm`, for MCP client configs: `node /path/to/trayful/packages/cli/bin/trayful.js mcp /path/to/project`.

`--version` prints the version from this package's `package.json`.

## The npm package

`pnpm package` (from the repo root) builds the published `trayful` package in `dist/`, with `scripts/release/package.ts`:

- `trayful.mjs`: the CLI, server, core and formats bundled into one file with esbuild, so the package has no dependencies to install.
- `trayful.js`: the `trayful` command. It checks for Node.js 22.12 or newer, then loads the bundle.
- `resources/`: the built browser app, the starter project, the JSON Schemas, the docs and the agent skill, where the server's `resourceDir` looks for them.
- `package.json` (generated, with this package's version), `README.md` (from [`npm/README.md`](npm/README.md), the npm page), `LICENSE.md` and `THIRD_PARTY_LICENSES.md` (the licence of every package bundled into the CLI or the browser app).

Try it the way a user would: `cd packages/cli/dist && npm pack`, then `scripts/release/test-package.sh packages/cli/dist/trayful-<version>.tgz` from the repo root. It installs the tarball in an empty folder and runs `npx trayful --version`, `new`, `play` and an MCP handshake there. CI packs the package once and runs this script on Linux, macOS and Windows with Node 22 and 24; the packed tarball is attached to each run as `npm-package`.

With `TRAYFUL_SMOKE_TEST=1` set, `play` starts, checks that the app is served, and exits; CI uses this.

Exit codes: `0` success, `1` the project has errors (or the server could not start, or there is nothing to migrate), `2` wrong usage.

Test with `pnpm vitest run packages/cli` from the repo root. The tests live in `test/`, in the same folders as the code they test in `src/`.
