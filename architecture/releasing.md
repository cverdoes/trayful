---
title: Releasing
kind: contributing
order: 3
summary: Publishing a version to npm and ghcr.io from a tag, and keeping dependencies current.
---

Each pull request that changes what users get adds its lines for [CHANGELOG.md](https://github.com/cverdoes/trayful/blob/main/CHANGELOG.md) as a file of its own in `changes/`, named after its topic, rather than editing the changelog: pull requests that all added to the top of `## Unreleased` conflicted with each other. A version is published to npm by pushing a tag. Run `pnpm changes:fold` to move the waiting entries into `## Unreleased` (it starts the section if a release used it up), set the new version in `packages/cli/package.json`, rename `## Unreleased` to the version and fill any gaps, merge that to `main`, then tag the merge commit:

```sh
git tag v0.2.0 && git push origin v0.2.0
```

`pnpm release:prepare <next|release|patch|minor|major|version>` does the first steps on your own computer (add `--dry-run` to only look): it sets the version, runs the same fold as `pnpm changes:fold`, renames `## Unreleased` to the version, pins the examples for a full release, then prints what users get and the tag commands. It never commits, tags or pushes.

Only the maintainer pushes release tags. Version 0.1.0 was published by hand before the workflow existed, so there is no `v0.1.0` tag; never create one, as it would try to publish 0.1.0 again.

The Release workflow (`.github/workflows/release.yml`) builds the package, checks that the tag matches the version, runs `scripts/release/test-package.sh` on it, publishes it to npm and makes a GitHub release with the tarball and the version's CHANGELOG.md section as its notes (`scripts/release/release-notes.sh`; the workflow stops before publishing if the section is missing). A version with a suffix, such as `0.2.0-rc.1`, goes to the `next` tag, so `npx trayful` keeps the last full release and `npx trayful@next` tries the new one. npm accepts the upload through [trusted publishing](https://docs.npmjs.com/trusted-publishers): the package's settings on npmjs.com name this repository, `release.yml` and the GitHub environment `npm`, so no npm token is stored anywhere.

Once npm has the version, the workflow's `image` job builds the Docker image for `linux/amd64` and `linux/arm64` and pushes it to the GitHub Container Registry as `ghcr.io/cverdoes/trayful`, signing in with the workflow's own `GITHUB_TOKEN`. A version such as `0.4.0` is tagged `0.4.0`, `0.4` and `latest`; one with a suffix gets only its own tag, so `latest` stays on the last full release. The image holds the same bundle as the npm package (`pnpm package`, built once, since it is plain JavaScript), plus git, and runs as the user `node`. A newly created package on ghcr.io is private: after the first release with an image, set it to public once under the package's settings (**Package settings → Change visibility**), and check that it is linked to this repository.

## Prereleases for extensions

Extensions in other repositories build on `trayful/server` (see [Extending the server](extending.md)). To let them try a change to it before a release, publish a prerelease: set the version to the coming one with a `-next.N` suffix, such as `0.4.0-next.1`, note it in CHANGELOG.md, merge, and tag it like any other version (`v0.4.0-next.1`). The Release workflow sends it to the `next` tag, so `npm install trayful@next` gets it and `npx trayful` keeps the last full release. Raise `N` for each one, and drop the suffix for the release itself.

## Dependencies

Dependabot opens weekly pull requests for npm packages, GitHub Actions and the Docker base image (`.github/dependabot.yml`). The Audit workflow runs `pnpm audit` on every push and pull request and each Monday, and fails on any high or critical advisory; fix it by updating or replacing the package, not by ignoring the advisory.
