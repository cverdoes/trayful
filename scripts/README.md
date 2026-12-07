# Scripts

The tooling behind the `pnpm` commands and CI, one folder per purpose. Run each one through its `pnpm` command where it has one; the commands stay the same when a script moves. Their tests are in `test/`, in folders that mirror these.

## `checks/`: generated files and the checks `pnpm check` runs

| Script                 | Command                                 | What it does                                                                 |
| ---------------------- | --------------------------------------- | ---------------------------------------------------------------------------- |
| `generate.ts`          | `pnpm generate`, `pnpm check:generated` | Writes the JSON Schemas and the format reference from the format schemas.    |
| `public-api.ts`        | `pnpm api`, `pnpm check:api`            | Writes `packages/server/public-api.md`, every name `trayful/server` exports. |
| `check-colours.ts`     | `pnpm check:colours`                    | Fails when an app stylesheet names a colour outside `tokens.css`.            |
| `validate-examples.ts` | `pnpm validate:examples`                | Validates every project under `examples/`.                                   |

## `docs/`: the contributor site

| Script        | Command              | What it does                                                                          |
| ------------- | -------------------- | ------------------------------------------------------------------------------------- |
| `overview.ts` | `pnpm docs:overview` | Builds the architecture overview site into `.reports/overview/`; `--check` checks it. |
| `vault.ts`    | `pnpm docs:vault`    | Builds the same material as an Obsidian vault into `.reports/vault/`.                 |
| `overview/`   |                      | The code both share: reads the source and `architecture/`, writes the pages.          |

## `release/`: the npm package and releases

| Script               | Command                | What it does                                                                     |
| -------------------- | ---------------------- | -------------------------------------------------------------------------------- |
| `package.ts`         | `pnpm package`         | Builds the `trayful` npm package in `packages/cli/dist`.                         |
| `test-package.sh`    |                        | Installs a packed tarball in an empty folder and runs it as a user would.        |
| `changes.ts`         | `pnpm changes:fold`    | Folds the entries in `changes/` into `CHANGELOG.md`.                             |
| `prepare-release.ts` | `pnpm release:prepare` | Sets the version and names the changelog section; never commits, tags or pushes. |
| `release-notes.sh`   |                        | Prints the `CHANGELOG.md` section for one version, for the GitHub release.       |

## `ci/`: summaries on the CI run's page

| Script               | Command                | What it does                                                    |
| -------------------- | ---------------------- | --------------------------------------------------------------- |
| `quality-summary.ts` | `pnpm quality:summary` | Tests and coverage per package, complex functions, duplication. |
| `e2e-summary.ts`     | `pnpm e2e:summary`     | Browser tests per spec file and how they ended.                 |

## `dev/`: running Trayful from a clone

| Script      | Command    | What it does                                                               |
| ----------- | ---------- | -------------------------------------------------------------------------- |
| `dev.ts`    | `pnpm dev` | The Trayful server on a project plus the Vite dev server with hot reload.  |
| `docker.sh` |            | Starts the server in a container (see `docs/guide/docker.md`).             |
| `tmpdir.ts` |            | Vitest setup: gives each test run a temporary folder and removes it after. |
