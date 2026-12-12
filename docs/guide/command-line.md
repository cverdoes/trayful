# Command line

| Command                                          | What it does                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| `trayful new <folder> [--name <name>] [--empty]` | A new project from the starter template, or an empty one with `--empty` |
| `trayful play [folder]`                          | Open the table in your browser; see [its options](#play-options)        |
| `trayful mcp [folder]`                           | MCP server on stdio, for agents                                         |
| `trayful validate <project-dir> [--json]`        | Check a project and report problems with file, line and column          |
| `trayful migrate <project-dir>`                  | Rewrite a `trayful/1` project in the current file format                |
| `trayful skill [repo-dir]`                       | Copy the agent skill into a repository, for agents without MCP skills   |

Run them as `npx trayful …`, or as `pnpm trayful …` from a clone of this repository. See the [CLI README](../../packages/cli/README.md) for every option.

`play` and `mcp` take a project's folder or a folder of projects. Either way Trayful serves the folder of projects: started on `my-game`, it serves the folder `my-game` is in and opens `my-game` first, so the table menu also lists the games beside it and **New project…** adds one there. The first time it serves a folder that holds other files too, such as your home folder, it asks first; `--yes` answers for it. Trayful keeps its own files, such as the players who joined, in `.trayful/` in that folder, which leaves itself out of git.

## Play options

Options for `trayful play`, after the folder:

| `trayful play` option | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `--project <id>`      | In a folder of projects, the one to open first                |
| `--table <name>`      | Open or create another saved table, e.g. `--table b`          |
| `--seed <n>`          | Shuffle seed for a new table, for repeatable games            |
| `--setup <name>`      | Setup for a new table; `none` lays everything out             |
| `--players <n>`       | Players to set up a new table for, if its setup takes a count |
| `--port <n>`          | Use another port than 4317                                    |
| `--no-open`           | Do not open a browser window                                  |
| `--share`             | Let others on your network join, by invite link               |
| `--tunnel`            | Let others anywhere join, through a Cloudflare tunnel         |
| `--container`         | Run inside a container; see [Run it in Docker](docker.md)     |
| `--no-pace`           | Answer agents at once, not after people have seen each move   |
| `--yes`               | Serve a folder with other files in it without asking first    |
