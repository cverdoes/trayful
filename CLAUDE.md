# Working on Trayful with Claude

This file is for Claude sessions, wherever they run. The pages in [`architecture/`](architecture/README.md) explain the code; read the ones that touch your change before you start:

- [Develop Trayful](architecture/develop.md): commands, repository layout, generated files.
- [Code quality](architecture/code-quality.md) and [How we work](architecture/how-we-work.md): the limits CI enforces, where tests go, and what to update along with the code.
- [The decisions behind the shape](architecture/decisions.md): why Trayful is built the way it is. Changing one of these is a question for the maintainer, not a refactoring.
- [What Trayful is, and is not](architecture/scope.md), [Extending the server](architecture/extending.md), [Releasing](architecture/releasing.md) and the [glossary](architecture/glossary.md).

What follows is how the maintainer, Claes, wants Claude to work, on top of those pages.

## Working with the maintainer

- Write in English: code, commits, pull requests and chat, even when a message to you is in Swedish.
- Never review, comment on or reply to comments on a pull request on GitHub, and never post a CI failure explanation there either. Report it to Claes in the conversation instead.
- Every pull request description has a **Blast radius** section: a short, high-level summary of what changes in the source code (not tests or docs), and what it could affect, so Claes can judge the impact. Give the same summary when you report the pull request. For a change to docs only, say so.
- Claes releases by merging the release pull request; the Release workflow then tags and publishes. Claude never pushes a tag or publishes to npm. A pull request that changes what users get adds its changelog lines as a file of its own in `changes/`, not to `CHANGELOG.md`, so pull requests never conflict there (see [Releasing](architecture/releasing.md) and `changes/README.md`). The `release` skill in `.claude/skills/release/` has the steps for a release pull request.
- When a choice changes what Trayful is or does for people, ask. When it can be undone after Claes has seen it, such as a branch or a pull request, go ahead and say what you did.
- **Claes often works from his phone.** What he has to do should be a merge in the GitHub app or a choice in the conversation, not a terminal command or a GitHub settings page. When a step can only be done at a computer (a server, secrets, repository settings), say so at the start, grouped, so he can save it for later. Put the summary and screenshots in the report, since a long diff is hard to read on a phone.
- **A single fix with no product choice goes straight to a pull request**; ask for a plan first only for work of several pull requests or a choice about what Trayful does.
- **One pull request per batch.** When a piece of work takes several steps, build each on an intermediate branch named after the work branch (`<branch>-<step>`), merge each into the work branch with `git merge --no-ff`, and open one pull request from the work branch. Claes merges once, and the merge commits keep the steps apart for review.
- **These rules live here.** This file is where Claes's standing rules for Claude are kept; add a new one here, not only in a session's memory.

## While you work

Keep each run small; the full check comes once, at the end.

- **Find code with Graphify** when its MCP tools are there (`cverdoes/trayful` is indexed): `graphify_find` for a definition, `graphify_callers`, `graphify_impact` and `graphify_tests_for` for what a change touches. Its answers name the commit they were built from; read the current file for anything changed since. Use grep for literal strings, config values and files it does not index.
- **Run only what your change touches** while iterating: `pnpm vitest run <test files or folders>`, `pnpm eslint <files>`, `pnpm typecheck`, and one browser test with `pnpm test:e2e e2e/<name>.spec.ts`. When a run fails, re-run only what failed while you fix it.
- **Keep long output out of the conversation:** send it to a file and read the failures, for example `pnpm check > /tmp/check.log 2>&1; tail -40 /tmp/check.log`.

## Before opening a pull request, or pushing to one

1. Run `pnpm check` once the change is done, and fix everything it reports. Fix lint findings in the code; never switch a rule off with an `eslint-disable` comment or a suppressions file. A change to no code at all (docs, `CHANGELOG.md`, `changes/`, version numbers) runs `pnpm lint`, `pnpm validate:examples`, `pnpm docs:overview --check` and `pnpm vitest run scripts` instead; CI runs the rest.
2. Review your own diff (`git diff origin/main...`) against [REVIEW.md](REVIEW.md). Read it as a reviewer seeing the code for the first time, not as its author.
3. When the diff touches `packages/server`, `packages/owner`, project loading in `packages/formats`, or how the app shows what the server sends, do the [security pass](REVIEW.md#security-pass) as a separate read, after the review: who could call this, with what, and what do they get.
4. Fix every **Blocking** and **Should fix** finding before pushing. Fix **Nits** when they are cheap. If you decide to leave a finding, say why in the PR description.
5. Read the diff once more for the slips self-review has missed before:
   - A doc comment left on the wrong function, or dropped, after a scripted insert or rewrite.
   - The same problem fixed two different ways in one diff; share one helper.
   - A config override wider than its reason; scope it with `files:`.
   - A cast such as `as Buffer` to quiet a rule, where a small typed helper would do.
   - One expression split into tiny helpers that read worse than one helper read top to bottom.

This local review is the only review Claude does.

## Conventions that are easy to miss

- **Invariants live in types.** Read-only table objects, `whereIs`, `table/refs.ts`, `CommandOf` and `parseCommand` encode what core relies on; REVIEW.md lists them. Use them in new code, and keep them in a refactor: removing or weakening one needs a reason in the pull request.
- **Local use stays as it is.** Features for a Trayful on a server (owner mode, git-backed projects, extensions) are opt-in. Without their flag or extension, `trayful play` on a designer's computer behaves exactly as before.
- **Docs.** `docs/` is for game designers: the user guide in `docs/guide/`, the HOWTO guides and the format reference. It ships in the npm package and agents read it over MCP. `architecture/` is for contributors and does not ship. Put each change in the half its reader uses.
- **Images for the README and guides** go in `.github/readme/`, never in `docs/`, because everything in `docs/` ships in the npm package.
- **The interface** uses the design tokens in `packages/app/src/tokens.css` and the shared components in `packages/app/src/ui/`; no component library. Colour values live only in `tokens.css` (`pnpm check:colours`). New icons are Lucide, copied in as inline SVG, with the licence in `THIRD_PARTY_NOTICES.md`.
- **Drawing speed.** Complex SVG filters (paper grain, wide blurs) in example art are slow on the canvas. `e2e/performance.spec.ts` has a budget; when it fails, find what made drawing slower rather than raising it. Measure at a device scale factor of 2, not 1.
- **Dependencies.** `@types/node` stays on the oldest supported Node major (22, see `.nvmrc` and `engines`); close updates to a newer major. Exact pins of `eslint-plugin-sonarjs`, `@playwright/test`, `esbuild` and `@modelcontextprotocol/sdk` are deliberate; bumping them is fine when CI passes. Fix an audit advisory by updating the package; ignore one in `pnpm-workspace.yaml` only when no fix exists, with the reason beside it, and take it out once one does.

## Running the browser tests in a cloud container

The container's Chromium may not match the pinned Playwright. Run `pnpm build` first, then point Playwright at the installed browser through `launchOptions.executablePath` (for example `/opt/pw-browsers/chromium`) in a local, uncommitted change to the Playwright config. Artifact downloads from CI may be blocked there; CI prints each failed test's `error-context.md` into its log for that reason.
