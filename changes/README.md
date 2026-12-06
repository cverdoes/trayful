# Changelog entries waiting for a release

A pull request that changes what users get adds a file here, named after its topic
(such as `project-page.md`), instead of editing `CHANGELOG.md`. The file holds its
lines for the changelog's `## Unreleased` section, each starting with `- `, written
for people who use Trayful. Separate files mean two pull requests never conflict
over the same lines.

The release pull request runs `pnpm changes:fold`, which moves every file's lines
into `## Unreleased` in `CHANGELOG.md` and deletes the files, before renaming the
section to the version.
