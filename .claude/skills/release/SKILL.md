---
name: release
description: Prepare a Trayful release or prerelease. Use when asked to summarise changes for a release, bump the version, or open a release pull request.
---

# Prepare a Trayful release

[Releasing](../../../architecture/releasing.md) has the background. These are the steps. Claes merges the release pull request, and the Release workflow then tags and publishes; never push a tag or publish to npm.

## 1. Summarise what changed

1. Find the last release tag: `git fetch --tags origin && git describe --tags --abbrev=0 origin/main`.
2. List the pull requests merged since then, with their titles: `git log --merges --first-parent --format='%s: %b' <tag>..origin/main`.
3. Read `## Unreleased` in `CHANGELOG.md` and the entry files waiting in `changes/`, and compare. A pull request that changes what users get, a security fix in a bundled dependency included, needs a line. Changes for contributors only (CLAUDE.md, architecture, dev container, CI, dev dependencies) stay out.
4. Propose a version: a minor bump while Trayful is 0.x, a patch bump for fixes only, and a `-next.N` suffix for a prerelease for extensions.
5. Reply with what users get, grouped by topic, what `## Unreleased` is missing, and what the release pull request will change. Ask before opening it.

## 2. Open the release pull request

`pnpm release:prepare <next|release|patch|minor|major|version>` does the version, changelog and example-pin edits below in one go (`--dry-run` to look first); then fill the gaps it reminds you of. Change only these:

- `version` in `packages/cli/package.json`.
- `CHANGELOG.md` and `changes/`: run `pnpm changes:fold`, which moves the entries in `changes/` into `## Unreleased` and deletes their files, then rename `## Unreleased` to `## <version>` and add the missing lines. Grouping entries under topic headings is fine; keep their wording.
- The `trayful` pins in `examples/extension/package.json` (exact) and `examples/referee/package.json` (`^`).
- Release names in the docs, such as `v<version>` in `docs/howto/host-your-own.md` (`grep -rn 'v0\.' docs`). Skip this for a prerelease.

No code changes, so run the short check from CLAUDE.md (`pnpm lint`, `pnpm validate:examples`, `pnpm docs:overview --check`, `pnpm vitest run scripts`), not the full `pnpm check`. If `pnpm-lock.yaml` changes after `pnpm install`, commit it.

The pull request's **Blast radius** is "No source code changes", followed by what moves. Report it with a line saying that merging it publishes `<version>`.

## 3. After Claes merges it

The merge starts `.github/workflows/release.yml`, which tags the merge commit `v<version>` and publishes. A run can take a minute or two to appear. If the run fails, report the failing step in the thread; a re-run of the failed jobs is safe, since tagging and publishing are skipped when already done. Report when the run passes and `npm view trayful@<version> version` answers. A prerelease lands on the `next` tag, not `latest`.
