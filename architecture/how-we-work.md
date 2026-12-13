---
title: How we work
kind: onboarding
order: 5
summary: Where things live, the checks a change must pass, and what to update along with the code.
---

[[concept:develop]] has the commands. This page says how they fit together.

## Where things live

| Path                   | What it holds                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `packages/<name>/src`  | The code, in sub folders that follow the layers (each package has a page here).                    |
| `packages/<name>/test` | Unit tests, in the same folders as the code they test.                                             |
| `e2e/`                 | Browser tests: a real server, a real Chromium, and two players or an agent where it matters.       |
| `examples/`            | Projects that are validated in CI and used by tests and guides. Harvest Moon uses every file kind. |
| `docs/`                | For game designers: the user guide, HOWTO guides and the format reference. Ships in npm and MCP.   |
| `architecture/`        | These pages, for people working on the code. Not shipped.                                          |
| `skills/trayful/`      | The agent skill `trayful skill` installs into a game's repository.                                 |
| `scripts/`             | Tooling in folders by purpose (`scripts/README.md`); tests in `scripts/test/`, mirroring them.     |

## The checks

`pnpm check` runs everything CI runs: lint and formatting, type checks, unit tests with coverage, generated files, the examples, this overview's `--check`, and `pnpm quality` (layers, unused code, duplication). CI also runs the e2e suite, the README's quick start on a clean checkout, the Docker image, and the npm package on Linux, macOS and Windows. A separate Audit workflow fails on any high or critical advisory.

The limits are fixed (see [[concept:decisions]], entry 14): cognitive complexity 15, nesting depth 4, at most 4 parameters, 80 lines per function, 400 lines per file, and a coverage floor per package that rises as tests are added. Fix the code; never switch a rule off.

## Testing

- **Core logic** gets unit tests in [[core]]: commands, placement, views. Most behaviour can be shown there without a browser.
- **Properties of the core** that must hold for every table are checked on random games in `packages/core/test/properties/` with [[npm:fast-check]]: a refused command changes nothing, no piece is made or lost, undo and redo restore exactly, tables save and load unchanged, and two tables that differ only in what a player may not see look the same to them. The server's property tests in `packages/server/test/properties/` play the same random moves at real sessions: a playtest replays to the table as it was at every step, and two tables that differ only in pieces hidden from a player send that player exactly the same messages. The same folder checks random edits to the examples' YAML files (the file then holds what the edit meant, keeps its comments, and comes back byte for byte when nothing changed) and random requests against the host check (no proxied request, other address or other website counts as the host). In `packages/formats/test/properties/`, random old component types must look the same after the upgrade to the current format as the first renderer drew them, and random CSV tables must read back cell for cell; `packages/owner/test/properties/` checks that no changed, expired or foreign owner credential is accepted. `packages/app/test/print/properties/` lays random components out on random paper: everything is printed once, in order, inside the margins and off each other, with crop marks clear of every picture and each back behind its front. A new command gets a line in the move builder in `games.ts`, so it is played in both. A failure prints the seed that found it; pass it to `fc.assert` to replay.
- **The server** is tested with real sessions, real WebSockets and a real MCP client against example projects.
- **The app's** plain modules have unit tests; its React components are covered by the e2e suite instead and left out of the coverage report.
- **Flows** a person sees (drag a card, invite a friend, design a component) get an e2e test.

## What to change along with the code

| When you change              | Also change                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------- |
| A schema                     | Run `pnpm generate`, update an example, and commit the generated files.         |
| A command, setup step or CLI | The user guide in `docs/guide/` or [[concept:develop]], in the same change.     |
| What a HOWTO guide shows     | The guide; `scripts/test/docs/docs.test.ts` checks quoted files and links.      |
| An MCP tool                  | The agent skill in `skills/trayful/`; its test fails otherwise.                 |
| Something these pages name   | The page; `pnpm docs:overview --check` fails on a broken symbol link.           |
| A dependency                 | Its reason on [[concept:technology]]; the check fails on an unexplained one.    |
| What users get               | A file in `changes/` with its changelog lines (see `changes/README.md`).        |
| A release                    | `CHANGELOG.md` and the version in `packages/cli/package.json`, then a `v*` tag. |

## Branches, pull requests and releases

Work happens on branches and lands on `main` through pull requests once CI is green. Dependabot opens weekly updates for npm packages, GitHub Actions and the Docker base image. Merging a new version in `packages/cli/package.json` to `main` (or pushing a `v*` tag) runs the Release workflow, which tags the commit, tests the package and publishes it to npm with trusted publishing, so no npm token is stored anywhere, and then the Docker image to `ghcr.io/cverdoes/trayful`. The Pages workflow publishes this overview from `main`.

Changes made by Claude sessions follow `CLAUDE.md`: run `pnpm check`, review the diff against `REVIEW.md` locally before opening a pull request, and never review or comment on pull requests on GitHub.

## Where to go next

Follow an interaction from the home page, such as [[concept:drag-onto-a-row]], and open the modules it names. The [[concept:glossary]] has the words the code uses.
