# Review guide

How Claude reviews its own changes in this repository, locally, before opening a pull request.
The build already enforces the mechanical limits: lint, type checks, complexity and size limits,
package boundaries, unused code, duplication and test coverage. This review covers what a tool
cannot measure: whether a person new to the code would understand it and could change it safely.

Only review code the change adds or modifies. Give each finding a severity:

- **Blocking**: a defect, or a design problem that will be expensive to undo later.
- **Should fix**: makes the code noticeably harder to understand or change.
- **Nit**: a small improvement; take it or leave it.

Skip anything the linters already catch, and skip pure formatting.

## What to look for

**Readability**

- Names say what a thing is or does in the language of the domain: tables, components,
  stacks, decks, hands, players. No `data`, `info`, `handle2`, `tmp`.
- A function reads top to bottom at one level of abstraction. Details live in well-named helpers.
- Comments explain why, not what. A comment that restates the code is noise; a missing
  comment on a surprising decision is a finding.
- No clever code where plain code would do.

**Responsibilities (SOLID, pragmatically)**

- Each module and function has one reason to change. Flag functions that parse, decide and
  render at once, or files that mix unrelated concerns.
- New behaviour extends existing seams (a new command, a new component kind, a new MCP tool)
  rather than adding special cases to shared code with `if kind === ...` chains.
- Dependencies point downwards: formats, then core, then server and app, then cli.
  Core stays pure: no I/O, no clocks, no randomness outside the seeded RNG.
- Interfaces are small; callers do not depend on fields they never use.

**Consistency with the codebase**

- UI and MCP changes go through the shared command layer, so undo and multiplayer keep working.
- File format changes come with schema, generated reference docs and an updated example.
- Errors that reach a person (UI, CLI, MCP) say what went wrong and what to do about it.

**Invariants in types**

Assumptions the code relies on are written into types, so breaking one takes a
deliberate edit rather than a slip. New code goes through them; a change that removes
or weakens one is **Blocking** unless the pull request says why.

- Table objects are read-only (`Piece`, `Stack`): a change is a new object, made with
  `withChanges` or a spread, because undo compares objects by identity.
- Where a piece is comes from `whereIs`, and code that cares switches over its answer,
  rather than reading `parent`, `hand` and `bag` one by one.
- Targets and references (`hand:<player>`, `surface:<id>`, `owner/target/index`, player
  ids) are spelled and read only in `core/table/refs.ts`.
- Point spots and area spots are different types (`PointSpot`, `AreaSpot`); code that
  needs an area takes `AreaSpot` instead of asserting `area!`.
- A stack's pieces come from `itemsOf`, `piecesOf` or `pieceAt`, never a cast.
- A command function takes `CommandOf<'type'>`. JSON from outside (sockets, logs) becomes
  a `Command` only through `parseCommand`, whose schema is checked against the type.
- A `switch` over a union names every member; a `default` there hides the next one.
- Prefer a new type, union or smart constructor over a comment that says "always" or
  "never". When an invariant can only live in a comment, say why.

Lint catches the mechanical part (casts to these types, hand-spelled targets, `delete` in
core, non-exhaustive switches). The rest is for this review.

**Tests**

- New behaviour has a test at the lowest level that can show it: core logic in unit tests,
  user flows in the e2e suite.
- Tests describe behaviour, not implementation details, and their names read as sentences.

## Security pass

A second, separate read of the diff, done after the review above, for every change to
`packages/server`, `packages/owner`, `packages/formats` loading, or how the app shows what
the server sends. Read it as someone trying to get in, not as its author. Security findings
are **Blocking** unless they need an unlikely setup, then **Should fix**.

Trayful's callers, from most to least trusted: the **host** (this computer, or the owner
signed in), the host's **agents** over MCP, **engines** the host let in, **guests** invited to
one table, **anyone else** who has the tunnel or server address, and **other websites** open in
the host's browser. Project files are untrusted too: kits come from other people, and a
git-backed Trayful takes in whatever is pushed.

**Access**

- Each new route, socket message and MCP tool says who may use it, and the check is there:
  `hostOnly`, `allowed` for one table, or listed as open in `routes/guards.ts` on purpose.
- Access decisions use the matched route (`routeOf`), never the raw `request.url`: Fastify
  decodes `%xx` before it matches, so `/w%73` is `/ws`.
- A guest's request names its table; check the table they name, not the one they were invited to.
- Reading never creates: a GET or a socket opened by a guest does not make tables, files or players.
- State changes from a browser pass the origin check; nothing new is added to the token-only routes
  without a token or signature check of its own.

**Hidden information**

- Everything sent to one player goes through `viewFor` and the aliases; nothing new is broadcast
  to every listener when only the host or one player should see it.
- Answers meant for the host or its agent (pictures, prompts) are taken only from them.

**Untrusted input**

- Every path from a request, a kit or a repository goes through `inside()` with its realpath check,
  including paths a project file names.
- No shell; git gets `--` before anything a person typed, and names pass `checkBranch` or similar.
- Text a guest or a kit sets (names, rules, images) can reach an agent: treat it as data, and never
  let it pick which tool runs or where something is sent.
- No `innerHTML`; images from projects keep their CSP and `nosniff`.

**Limits and secrets**

- Anything a guest can send has a size limit (body, socket message), and anything they can make
  has a count limit.
- Tokens and secrets are never logged, written to the project or the repository, or sent to a host
  they were not meant for.

**Tests**

- Every access rule the change adds has a test as a caller who should be turned away: a guest of
  another table and someone with no invite, both from a remote address (`x-forwarded-for`), and with
  the route spelled another way (`%xx`) where the guard matches on it.
