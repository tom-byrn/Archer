# Archer CLI

`archer` works with Archer documents from the command line. It checks and
formats `.arch` files, keeps a file in sync with a project in your workspace,
and runs the [MCP server](mcp.md) for agents that can only start local
servers. The npm package is called `archerctl`.

`check` and `fmt` need no account, so they fit CI and pre-commit hooks.
Commands that touch a workspace (`push`, `pull`, `list`, `workspace`, `mcp`)
sign in the same way agents do and act as you.

The CLI and the MCP server share their code. `archer check` finds the same
problems as the MCP tool `validate_source`, and `archer push` saves through
`create_project` and `update_project`, with the same validation.

## Install

Archer needs Node.js 20 or later. Run it without installing:

```sh
npx archerctl check
```

Or install it once and use the `archer` command:

```sh
npm install -g archerctl
archer --version
```

The examples on this page use `archer`. With `npx`, write `npx archerctl`
in its place.

## Quick start

```sh
archer init                     # architecture.arch, plus the MCP server in .mcp.json
archer check                    # validate every .arch file under this directory
archer login                    # sign in with GitHub in your browser
archer push architecture.arch   # create the project in your workspace
```

`push` prints the editor link. Once a file has been pushed, `push` updates the
same project and `pull` brings the canvas's changes back:

```sh
archer push architecture.arch -m "Split the API into two services"
archer pull architecture.arch --force
```

## Commands

`archer --help` prints a summary of all of them. Options can go before or
after the command.

### `archer check`

```
archer check [paths…] [--json] [--offline] [--strict] [--code [--root <dir>] [--report]]
```

Validates documents and prints every problem. With no paths it checks every
`.arch` file under the current directory, skipping `node_modules`, `.git`,
`dist` and `.next`. A directory is searched the same way, and a file is
checked whatever its extension. `-` reads a document from stdin.

A document can keep parts of itself in other files (`use "./billing/billing.arch"`
or `import "./billing/billing.arch" as billing`, see the language spec §2.2).
Checking a file checks every file it reaches, and each problem is reported in
the file it is in:

```console
$ archer check architecture.arch
services/billing/billing.arch:7:1: error E101: Connection target 'nowhere' does not resolve to a declared component.
```

```console
$ archer check
bad.arch:2:1: warning W301: Unknown type '@my.thing' on 'a' — rendering as a generic component.
bad.arch:3:1: error E002: Duplicate component id 'a' in the top level.
bad.arch:4:1: error E101: Connection target 'ghost' does not resolve to a declared component.
FAILED — 2 files, 2 errors, 1 warning
```

Each problem is one line on stdout,
`<file>:<line>:<column>: <severity> <code>: <message>`, followed by a summary
on stderr. Only errors fail the check: it exits `1` when any file has one, and
`0` when there are only warnings. With `--strict`, warnings fail it too. The
codes are listed in the [language reference](language-spec.md#8-validation).

| Option | Description |
| --- | --- |
| `--json` | Print a machine-readable report instead (see [Output formats](#output-formats)). |
| `--offline` | Don't fetch the current workspace's custom types. |
| `--strict` | Exit `1` on warnings too, so CI can fail on them. |
| `--code` | Also check each document against the code its `src` paths name (see [Check against the code](#check-against-the-code)). |
| `--root <dir>` | With `--code`: the repository root that `src` paths are relative to. The default is the nearest folder above the `.arch` file that holds `.git`, else the file's own folder. |
| `--report` | With `--code`: send the findings to the file's project, where they show on the canvas. |

Signed in, `check` first fetches the custom types of your current workspace,
so `@custom.*` tags validate cleanly. Signed out, with `--offline`, or when
the request fails, it checks against the built-in catalog only. An unknown
type is just a warning (`W301`), so this never turns a passing file into a
failing one. That holds under `--strict` too: without the workspace's types
a `@custom.*` tag can't be told from a typo, so its `W301` is printed and
doesn't fail the check.

#### Check against the code

A component's `src` lines say where it lives in the repository, and the
connections say which components depend on each other. `--code` compares both
with the code:

```console
$ archer check architecture.arch --code
architecture.arch:12:1: warning W310: web imports billing in code (apps/web/app/checkout/page.tsx → services/billing/src/index.ts, and 2 more), but no connection joins them
architecture.arch:20:3: warning W309: billing.ledger names src "services/billing/ledger", but there is no such file or folder in the code
architecture.arch: hint: 1 connection joins components whose code never imports the other's: web -> search. Calls over the network look like this too; any other may be a dependency the code no longer has.
ok — 1 file, 0 errors, 2 warnings
```

- `W309`: a `src` path doesn't exist under the root. URLs are skipped.
- `W310`: code in one component imports code in another, and no connection
  joins them. A connection joins them when each end is one of the two
  components, a component that contains it, or a part nested in it. Either
  direction and any arrow count. There is one warning per pair, on the
  importing component, with up to three of the imports.

Each file belongs to the component with the longest `src` that covers it. A
folder covers everything under it, so a component with `src "apps/web"` owns
the files that its nested components don't name. Two components with the
same `src` give its files to the deeper one. An import between a component and
a part nested in it never warns.

The hint lists the connections whose two ends both own code, where neither
side's code imports the other's. A call over the network looks the same, so
the hint is advice, not a warning.

The check reads JavaScript and TypeScript files only (`.ts`, `.tsx`, `.js`,
`.jsx`, `.mts`, `.cts`, `.mjs` and `.cjs`). It finds `import … from`,
`export … from`, `import "…"`, `require("…")` and `import("…")`, and follows
them to files under the root:

- relative paths, with the extension or `/index` left out, and `.js` written
  for a `.ts` file,
- `tsconfig.json` `paths` and `baseUrl`, from the nearest `tsconfig.json`
  above the importing file,
- workspace packages by name, through their `package.json` `exports`, `types`
  or `main`, from `dist/` back to `src/`.

Imports of npm packages and files that git ignores are left out. Files in
other languages count for `W309`, but their imports are not read.

`--report` sends the findings to the project that the file is linked to (by
`push` or `pull`, in `archer.json`), with the MCP tool `report_drift`. A
missing `src` path is `missing` on its component. An import that no
connection carries is `changed` on the importing component, with the imports
in its note. The report replaces the project's last one, so a clean check
clears it. `--report` needs a sign-in, and the project needs every component
the file names, so push the file first. When several files are checked, one
with no project is checked and left out of the report.

To fail CI when the code drifts from the document:

```sh
archer check architecture.arch --code --strict
```

A file that another checked file uses is checked as part of that document,
not on its own.

### `archer fmt`

```
archer fmt [paths…] [--check] [--layout] [--drop-comments]
```

Rewrites documents in canonical form: the form the app saves, with sections
in a fixed order, connections sorted and indentation normalized. Paths work as
for `check`. It prints `<file>: formatted` for each file it changes and
nothing for files that are already canonical.

| Option | Description |
| --- | --- |
| `--check` | Change nothing. Print `<file>: not formatted` for each file that would change, and exit `1` if there are any. |
| `--layout` | Also complete the `layout` block, giving every component without a position one from the auto-layout. |
| `--drop-comments` | Format files that contain `#` comments. |

A `#` comment isn't part of the document, so canonical form has no comments.
Rather than delete them silently, `fmt` refuses to rewrite a file that has
comments unless you pass `--drop-comments`. A `#` inside a string or a payload
isn't a comment.

`fmt` also refuses a file the parser rejects, with a syntax error (`E001`) or
a second `shape`, `icon` or `color` in one component (`E004`), because formatting it
would lose part of the file. Other errors, like an unresolved connection, don't stop it.
Either refusal is printed on stderr and makes `fmt` exit `1`.

With `-` as the path, `fmt` reads stdin and writes the formatted document to
stdout:

```sh
archer fmt - < draft.arch > architecture.arch
```

### `archer init`

```
archer init [file] [--title <title>] [--no-mcp]
```

Starts a project in the current directory:

- Writes a starter document to `architecture.arch`, or to `file`, which must
  end in `.arch`. The starter is valid, canonical, and uses each construct
  once. An existing file is never overwritten.
- Adds the hosted MCP server to `.mcp.json` as `archer` (see
  [Files](#mcpjson)), so agents that read that file find it. Other servers in
  the file are kept, and so is an existing `archer` entry. `--no-mcp` skips
  this step.

The document's title is `--title`, or the directory's name in title case
(`my-shop` becomes `My Shop`).

```console
$ archer init --title "My Shop"
architecture.arch: created
.mcp.json: created (MCP server "archer" → https://tryarcher.dev/mcp)

Next:
  archer check             validate every .arch file here (exit 1 on errors; --json for machines)
  archer guide             the language specification
  archer login             sign in with GitHub (in the browser), then: archer push architecture.arch
```

### `archer guide`

```
archer guide
```

Prints the Archer [language specification](https://tryarcher.dev/language)
as markdown. Hand it to an agent that has a shell but no MCP client:
`archer guide > ARCHER.md`.

### `archer login`

```
archer login [code] [--no-browser]
```

Signs you in with GitHub, in the browser. This is the standard MCP sign-in,
the same one an agent goes through when it connects to the server: the CLI
registers itself as "Archer CLI", opens the consent page, and receives the
result.

```console
$ archer login
Sign in to https://tryarcher.dev in your browser:
  https://…/oauth/authorize?response_type=code&client_id=…
Signed in to tryarcher.dev — workspace Personal (owner)
```

The sign-in page opens in your default browser, and its address is printed
too in case it doesn't. On your own computer that is all: the browser hands
the result to the CLI, which waits five minutes for it.

When the browser is on another machine (you're connected over SSH, or
`archer` runs in a container or a cloud shell), it can't hand anything to
the CLI. `login` notices, and the sign-in ends on a page of the app that
shows a code to paste back. `--no-browser` asks for this second way
anywhere. Where there is no terminal to ask in, `login` prints the address
and stops, and `archer login <code>` finishes the sign-in. See
[Signing in on a remote machine](#signing-in-on-a-remote-machine).

The session is saved in `~/.archer/auth.json` and renewed automatically. A
new `login` replaces it. What the CLI saves appears in the project's history
as "Archer CLI".

### `archer logout`

```
archer logout
```

Revokes the session and deletes it from `~/.archer/auth.json`. Prints
`Signed out of <app>`, or `Not signed in.` if there was no session.

### `archer workspace`

```
archer workspace [id] [--json]
```

With no `id`, lists your workspaces: Personal first, then the teams you
belong to, with your role in each. `*` marks the current one, which `push`,
`pull` and `list` act on.

```console
$ archer workspace
* user_2wKx9TqLm4RbVc7NpZ3hJd8sFyA  Personal  owner
  jn7dt5pzq1b3wk8m2c9x4v6hre0fs7ya  Acme  editor
$ archer workspace jn7dt5pzq1b3wk8m2c9x4v6hre0fs7ya
Now using Acme (editor) — 4 projects.
```

With an `id`, it switches. The current workspace is stored with your account,
not on this machine: switching here also switches every agent you've
connected, and switching in an agent (the MCP tool `use_workspace`) switches
the CLI. As a viewer you can `pull` and `list`, but `push` is refused.

### `archer list`

```
archer list [--json]
```

Lists the projects in the current workspace, most recently updated first:
one `<id>  <title>` line each.

```console
$ archer list
k57bmtyf4pmj3fmrbrz9hq7qwn6ypcp5  Shop
k1792cxn5wm0fq8hq6dhz4v3sr7b2eay  Link Shortener
```

### `archer push`

```
archer push <file> [--project <id>] [-m <summary>]
```

Saves a file to your workspace. The first push of a file creates a project
and records the link in `archer.json`. After that, `push` updates the linked
project. `--project` updates a particular project instead, and links the file
to it.

```console
$ archer push shop.arch -m "First cut"
Created "Shop" — https://tryarcher.dev/documents/k57bmtyf4pmj3fmrbrz9hq7qwn6ypcp5
$ archer push shop.arch -m "Add a cache"
Updated "Shop" — https://tryarcher.dev/documents/k57bmtyf4pmj3fmrbrz9hq7qwn6ypcp5
```

The file is checked first. If it has errors, nothing is saved:

```console
$ archer push bad.arch
bad.arch:3:1: error E101: Connection target 'ghost' does not resolve to a declared component.
REJECTED — nothing was saved. Fix the errors and push again.
```

Warnings are printed but don't stop the push.

| Option | Description |
| --- | --- |
| `--project <id>` | The project to update (ids come from `archer list`). |
| `-m`, `--message <summary>` | One line for the project's history, next to "Archer CLI". A first push without one reads "Created the project". |

The project is saved in canonical form and laid out, and the file on disk is
left as you wrote it. Components that already exist keep their places on the
canvas, and new ones are placed automatically. If the file has a `layout`
block, its positions win over the canvas's: see
[Round trips with the canvas](#round-trips-with-the-canvas).

When the file uses other files, they go up with it, put together into one
project; a problem in any of them stops the push.

A project stored in a repository file is different: the file in the
repository is the source of truth, and `push` only updates the project's
unpublished draft (it says so). See
[Projects stored in a repository](#projects-stored-in-a-repository).

### `archer pull`

```
archer pull <file> [--project <id>] [--force]
```

Writes the project's saved document to the file, and links the file to the
project. Without `--project`, it pulls the project the file is linked to.
Pulling into a new file needs `--project`:

```sh
archer pull shop.arch --project k57bmtyf4pmj3fmrbrz9hq7qwn6ypcp5
```

If the file already exists and differs from the project, `pull` stops without
changing it. `--force` overwrites it. The pulled document is canonical and
ends with the `layout` block from the canvas, except for a project stored in a
repository file: that one is pulled without its `layout` block, exactly as the
app publishes it, so the result is ready to commit.

A project that keeps parts in other files is pulled back into them: each
file is written where its `use` line says, relative to the pulled file (the
`layout` block, when there is one, stays in the pulled file).

```console
$ archer pull shop.arch
archer: shop.arch differs from the project — pass --force to overwrite it.
$ archer pull shop.arch --force
shop.arch: pulled "Shop"
```

### `archer mcp`

```
archer mcp
```

Runs the Archer MCP server over stdio, for MCP clients that can only start
local servers. It passes every message on to the hosted server using your
`archer login` session, so the tools are exactly the hosted ones and nothing
runs locally. Register it with your client as the command `archer mcp` (or
`npx -y archerctl mcp`); the [MCP docs](mcp.md#clients-that-only-run-local-servers)
have examples.

stdout carries the protocol, and log messages go to stderr. When you're not
signed in, every request is answered with an error that says to run
`archer login`. The relay reads your session for each request, so once you
sign in, from any terminal, the next request works; reconnect the server in
your client if it gave up. The relay runs until the client closes its input.

### Global options

| Option | Description |
| --- | --- |
| `-h`, `--help` | Print usage, including the app the CLI talks to. `archer help` does the same. |
| `-v`, `--version` | Print the version. |

## Files

### `archer.json`

Links between local files and projects, written by `push` and `pull` in the
directory you run them from:

```json
{
  "projects": {
    "architecture.arch": "k57bmtyf4pmj3fmrbrz9hq7qwn6ypcp5"
  }
}
```

Paths are relative to that directory, so run `archer` from the same place
(usually the repository root). Commit the file so your teammates push to the
same projects. It holds only ids, never credentials. A link only works in the
workspace its project belongs to, so a team project needs everyone on the
team's workspace (`archer workspace <id>`).

### `.mcp.json`

`archer init` registers the hosted MCP server in the project's `.mcp.json`,
the file Claude Code and other MCP clients read:

```json
{
  "mcpServers": {
    "archer": {
      "type": "http",
      "url": "https://tryarcher.dev/mcp"
    }
  }
}
```

It holds no credentials either. Each person, and each agent, signs in for
themselves the first time they connect.

### `~/.archer/auth.json`

Your sign-in, one entry per server: the CLI's client registration, the
tokens, and the server's sign-in settings. Only you can read it (mode `0600`,
in a `0700` directory). It is only ever sent to the server it came from.
`logout` deletes the tokens and keeps the registration for the next `login`.
Between a `login` that printed an address and the `archer login <code>` that
finishes it, the file also holds that sign-in's one-time secret.

## Output formats

**Diagnostics.** `check` and `push` print one line per problem:

```
architecture.arch:4:1: error E101: Connection target 'ghost' does not resolve to a declared component.
```

The line and column are left out when a problem has no position. Documents
read from stdin are named `<stdin>`.

**`check --json`** prints one report for all the files:

```json
{
  "valid": false,
  "passed": false,
  "files": [
    {
      "file": "bad.arch",
      "valid": false,
      "errors": [
        {
          "code": "E101",
          "severity": "error",
          "message": "Connection target 'ghost' does not resolve to a declared component.",
          "line": 4,
          "col": 1
        }
      ],
      "warnings": []
    }
  ]
}
```

`valid` is false when any file has an error. `passed` is false when the
command exits `1`, which with `--strict` a warning causes too. `line` and `col` are only
present when the problem has a position. With `--code`, a file can also have
`hints`, the advice lines as strings. The exit code is the same as without
`--json`.

**`list --json`** prints the projects as `[{ "id", "title", "updated" }]`,
with `updated` as an ISO timestamp. **`workspace --json`** prints
`[{ "id", "name", "kind", "role", "current" }]`, where `kind` is `personal`
or `team` and `role` is `owner`, `editor` or `viewer`.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | The documents have problems: `check` found errors (or warnings, with `--strict`), `fmt --check` found unformatted files, `fmt` refused a file, or `push` was rejected. |
| `2` | The command couldn't run: a usage mistake, a missing file, no `.arch` files found, an invalid `archer.json` or `.mcp.json`, not signed in, a network failure, or an error from the server (no such project, not a member of the workspace, a viewer pushing). The reason is printed on stderr, after `archer:`. |

## Environment

| Variable | Description |
| --- | --- |
| `ARCHER_APP_URL` | The Archer app to use. Defaults to `https://tryarcher.dev`. The MCP server is `$ARCHER_APP_URL/mcp`, and sign-ins are kept per server, so a different app needs its own `archer login`. `archer --help` shows the current value. |

| `BROWSER` | The command `login` opens the sign-in page with, given the address as its one argument. Without it, `login` uses the desktop's own opener, and opens nothing where there is no desktop. |

Point `ARCHER_APP_URL` at another deployment, or at a local development server:

```sh
ARCHER_APP_URL=http://localhost:3000 archer login
```

## Recipes

### Check documents in CI

`check` and `fmt` need no sign-in. In GitHub Actions:

```yaml
name: Architecture
on: [push, pull_request]
jobs:
  archer:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx -y archerctl check
      - run: npx -y archerctl fmt --check
```

Drop the `fmt --check` step if you don't keep files in canonical form. To also
fail when the code drifts from the documents, run
`npx -y archerctl check --code --strict` in place of `check`.
Documents pulled from the app always are. `push` needs a person's sign-in, so
it doesn't belong in CI.

### Check before each commit

A Git `pre-commit` hook that checks the staged `.arch` files:

```sh
#!/bin/sh
files=$(git diff --cached --name-only --diff-filter=ACM -- '*.arch')
[ -z "$files" ] || npx -y archerctl check $files
```

### Round trips with the canvas

A file and its project can both change: you edit the file, and people and
agents edit the project on the canvas. `push` sends your file, and
`pull --force` takes the project's version. Neither merges, so pull before
you edit when the canvas may have changed.

Positions work differently. `push` keeps the canvas's positions for every
component that already exists, unless your file has a `layout` block: the
block's positions replace the canvas's. A pulled file ends with a `layout`
block, so pushing it later puts the components back where they were when you
pulled. To send only the architecture, delete the `layout` block before
pushing.

### Projects stored in a repository

A project can instead be stored in a `.arch` file in its GitHub repository
(created *From GitHub* in the app, or moved there with *Move to GitHub*).
That file, on its branch, is the source of truth: edit it and commit it with
the code it describes, and gate it with the CI steps above. The canvas
follows the branch, and edits made on the canvas come back to the repository
as pull requests. There's nothing to push: `push` to such a project only
updates its unpublished draft, and `pull` writes the architecture without
the `layout` block, ready to commit.

### Agents with a shell but no MCP

An agent can use Archer through the CLI alone. It learns the language from
`archer guide`, writes the document, and checks it with `archer check --json`
until the report is clean. You then `archer push` it, or the agent does, with
your sign-in.

### Team projects

Switch to the team's workspace, then push:

```sh
archer workspace                 # find the team's id
archer workspace jn7dt5pzq1b3wk8m2c9x4v6hre0fs7ya
archer push architecture.arch -m "Initial architecture"
```

Commit `archer.json`. Teammates switch to the same workspace, then pull and
push the same project.

## Agent skill

The Archer skill teaches a coding agent to keep a repository's `.arch` file
true to the code: when a change needs an edit to the file, how to write it,
and to run `archer check` and `archer fmt` before it commits. Claude Code,
Codex, Cursor and the other agents that read
[Agent Skills](https://agentskills.io) pick it up on their own. Install it in
the repository with the [`skills` CLI](https://skills.sh):

```sh
npx skills add https://tryarcher.dev --skill archer
```

It asks which of your agents to install it for (`-a claude-code` names one),
and `-g` installs it for all your projects instead. To read the skill first,
open `https://tryarcher.dev/.well-known/agent-skills/archer/SKILL.md`. Agents
that don't use skills can start from `https://tryarcher.dev/llms.txt`, which
lists the docs they need.

## Troubleshooting

**`Not signed in to … Run: archer login`.** You haven't signed in to this
app, or the session expired or was revoked. Run `archer login`. The message
names the app: sessions are per `ARCHER_APP_URL`.

**The browser didn't open.** Open the address `login` printed.

**`Timed out waiting for the browser sign-in.`** `login` waits five minutes
for the browser. Run it again.

**`No project with id … in the current workspace`.** The project is in
another workspace, or was deleted. Check `archer workspace` and
`archer list`. If the project is gone, remove its line from `archer.json` and
push to create a new one.

**`… differs from the project — pass --force to overwrite it.`** The file and
the project differ. That includes a hand-written file that is merely not in
canonical form. `--force` replaces the file with the project's version.

**`… has # comments, which formatting removes`.** Pass `--drop-comments`, or
put the notes in `desc` or a `markdown` payload, which are part of the
document.

**`This needs editor access; you are a viewer.`** You're a viewer in the
current workspace. Ask an owner to make you an editor, or push to a workspace
of your own.

**`check` is slow without a network.** Signed in, `check` asks the server
for your custom types, and waits up to 30 seconds before giving up. Pass
`--offline`.

### Signing in on a remote machine

Over SSH, in a container or in a cloud shell, the browser you sign in with
runs on a different machine from `archer`. `login` takes that from the
environment (an SSH session, or Linux with no display), and `--no-browser`
says so yourself. Open the printed address in any browser, on any device.
When you've signed in, the page shows a code and a button that copies it.
Paste it at the prompt:

```console
$ archer login
Sign in to https://tryarcher.dev in your browser:
  https://…/oauth/authorize?response_type=code&client_id=…
Paste the code the page gives you: MME0NJU4YTQ….wer1cGO2AaYw
Signed in to tryarcher.dev — workspace Personal (owner)
```

**With no terminal to type in.** An agent, a script or a CI job can't answer
a prompt, so there `login` prints the address and exits. Run it again with
the code to finish:

```console
$ archer login --no-browser
Sign in to https://tryarcher.dev in your browser:
  https://…/oauth/authorize?response_type=code&client_id=…
The page gives you a code. Finish with: archer login <code>
$ archer login MME0NJU4YTQ….wer1cGO2AaYw
Signed in to tryarcher.dev — workspace Personal (owner)
```

This is how to sign in an agent that works on another machine: it runs the
first command and gives you the address, you give it the code, and it runs
the second. Pressing Enter at the prompt leaves the sign-in open the same
way.

A code works once, and only for the latest `login` on that machine: it is no
use to anyone without what that `login` saved in `~/.archer/auth.json`. If
the page didn't load, its address works in place of the code.

<!-- site:end — the docs site (/docs/cli) renders this file up to here. -->

## Development

The CLI is `packages/cli`, written in TypeScript and bundled with tsup.

| Module | |
| --- | --- |
| `src/cli.ts` | Argument parsing, help, dispatch, exit codes. |
| `src/commands.ts` | The commands. |
| `src/codeGraph.ts` | `check --code`: the files under the repository root and the JS/TS imports between them, for `checkDrift` in `@archer/lang`. |
| `src/auth.ts` | Sign-in: an MCP SDK `OAuthClientProvider` backed by `~/.archer/auth.json`; the two ways `login` gets its code (a loopback listener, or a paste from the app's `/cli/callback` page, format in `@archer/mcp/cliLogin`); `logout`; and `connect()`, which gives the commands a signed-in MCP client. |
| `src/tools.ts` | `callTool`: calls a hosted tool and parses its JSON result, throwing `ToolError` on error results. |
| `src/relay.ts` | `archer mcp`: stdio on one side, the hosted server on the other. |
| `src/config.ts` | The app and MCP URLs, the version, `~/.archer`. |
| `src/starter.ts` | The document `init` writes. |

The CLI validates with `@archer/mcp/analysis` and `@archer/lang`, the same
code the MCP server runs, and does everything else by calling the hosted
server's tools, signed in like any other MCP client. It never talks to
Convex. The JSON results it reads are typed in `packages/mcp/src/contract.ts`,
and the server builds them with `satisfies`, so changing one of those results
breaks the build rather than the CLI.

Run it from the repository with `pnpm --filter archerctl dev -- <command>`.
From the repository it talks to local development (`http://localhost:3000`)
unless `ARCHER_APP_URL` says otherwise.

### Tests

```sh
pnpm --filter archerctl test
```

- `test/cli.test.ts` runs the commands that need no account in temporary
  directories.
- `test/account.test.ts` runs the real CLI end to end against `test/host.ts`:
  a stand-in OAuth authorization server (discovery, registration, PKCE,
  refresh-token rotation, revocation) and an app whose `/mcp` serves the real
  hosted tools over a fake Convex. It covers `login`, `push`, `pull`,
  `workspace`, `check --report`, token refresh, `logout` and `archer mcp`.
- `test/codeGraph.test.ts` runs the import scanner and resolver on small
  repositories written to temporary directories.
- `test/docs.test.ts` checks that this file documents every command and
  option in `archer --help`.

### Building and publishing

```sh
pnpm --filter archerctl build
cd packages/cli && pnpm publish        # prepublishOnly builds again
```

tsup bundles `src/cli.ts` into `dist/cli.js` (ESM, Node 20). It inlines the
private workspace packages (`@archer/lang`, `@archer/catalog` and the parts
of `@archer/mcp` the CLI uses), while real npm dependencies stay external. The
build fixes two values: the version, from `package.json`, and the default
app, from `ARCHER_DEFAULT_APP_URL` (default `https://tryarcher.dev`).
Set that variable at build time to target another deployment. Bump `version`
in `packages/cli/package.json` for each release, and keep
`packages/cli/README.md`, the npm page, in step with this file.
