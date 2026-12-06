---
name: archer
description: Keep a repository's Archer architecture file (.arch) true to its code. Use in a repository that has a .arch file whenever a change adds, removes, renames, moves or re-wires a service, app, package, data store, queue or outside provider, or the calls between them; when writing, checking or fixing a .arch file; and when the user mentions Archer or the architecture diagram.
---

# Archer

An `.arch` file is an Archer architecture document: components nested to any
depth, the connections between them, and views (sequences, flows, state
machines, data models). The canvas at tryarcher.dev is drawn from it. Keep it
true to the code, in the same commit as the code.

Run the CLI as `archer`, or as `npx -y archerctl` when it isn't installed.
`check` and `fmt` need no sign-in.

## Find the file

- `git ls-files '*.arch'`. The root is the file no other file names in a `use`
  or `import` line, usually `architecture.arch`.
- `archer.json`, if present, links a file to an Archer project:
  `{ "projects": { "architecture.arch": "<id>" } }`.
- No `.arch` file: there is nothing to keep. Don't create one unless asked
  (`archer init` starts one).

## When to edit it

Edit the file when your change adds, removes, renames, moves or re-wires
something it names:

- a component: a service, app, package, worker, data store, queue or outside
  provider;
- a connection: a call, query, message or import from one component to another;
- a `src` path: where a component's code lives;
- a view: a scenario a `sequence` or `flow` walks through, the states of a
  `states` block, the tables and fields of an `entities` block.

Leave it alone for work inside one component: a bug fix, a refactor, a new
function in an existing module. Match the document's level of detail: if it
has no component for things that small, don't add one.

## Write it correctly

Read the language once before you write: https://tryarcher.dev/language
(`archer guide` prints the same spec as markdown). Worked examples:
https://tryarcher.dev/language/examples. Follow the style of the file you edit.

The mistakes agents make:

1. **No `layout` block in a repository file.** Canvas positions live in
   Archer. Don't add one, and don't run `archer fmt --layout`.
2. **Ids and paths.** Ids are snake_case and unique among siblings
   (components and planes share them). Name a component by its dot-path from
   the root: `orders.api -> orders.db @sql`. A `plane` is never part of a path
   and never a connection end. Every endpoint must be declared (`E101`).
3. **Renames ripple.** Renaming or moving a component changes its path.
   Update every connection and every view that names it (sequence steps, flow
   `in` lanes, `states … of`, `entities … on`), in every file. Search for the
   old path before you finish.
4. **`src` is where the component is implemented:** a repo-relative folder or
   file, one `src` line per place (`src "apps/api/src/billing"`). Not the
   libraries and helpers it imports. When you move code, move its `src`.
5. **Views come after the connections** and name components by path. Every
   call in a `sequence` must travel on a declared connection (`W307`): add the
   connection rather than drop the step. A `states` block needs one
   `state <id> initial` (`W308`).
6. **Several files.** `use "./billing/billing.arch"` in a component's body
   keeps its inside in that file, where paths are relative to it
   (`checkout -> ledger`). A connection that leaves it goes in the file above,
   with full paths (`billing.ledger -> db`). Edit the file that holds what you
   change; paths never change.
7. **No `#` comments.** `archer fmt` refuses a file that has them. Put notes
   in `desc "…"`.
8. **New components get a `desc`, a `src` and a color** that matches their
   siblings (`color teal`).

## The loop

```sh
archer check     # every .arch file under here; exit 1 on errors
                 # fix what each line names: file:line:col: severity CODE: message
archer fmt       # canonical form, the form Archer saves
```

Repeat until `check` reports no errors (`E…`). Fix the warnings (`W…`) your
change caused. `archer check --json` gives a machine-readable report.

## Check the code against the file

`archer check --code [--root <dir>] [--strict] [--report]` also reads the code
the `src` paths name (JS/TS imports only):

- `W309`: a `src` path that doesn't exist. Fix the path, or delete the line
  with the code.
- `W310`: code in one component imports code in another, and no connection
  joins them. If the dependency is meant, add the connection (`web -> api`,
  typed with how they talk: `@http`, `@sql`, `@depends` for a direct import).
  If it isn't, fix the import.

`--root <dir>` is where `src` paths start when it isn't the current directory.
`--strict` exits 1 on warnings too, for CI. `--report` sends the findings to
the linked Archer project, where they show on the canvas (needs
`archer login`). Run it after any change that moves code or adds an import
between components.

## Pull requests

A pull request that changes a `.arch` file linked to Archer gets a comment
from Archer: the diagram, with the changes marked. In the pull request's
description, say in one line that the architecture changed and why ("Adds a
Redis cache in front of `orders.db` to cut read load"), so reviewers read the
diagram knowing the reason.

## Link to what you changed

Hand the user a link to exactly what you changed:
`https://tryarcher.dev/documents/<id>`, with the id from `archer.json`, an
`editor_url` from the MCP tools, or Archer's pull request comment. Add a hash:

| Hash | Opens |
| --- | --- |
| `#c=orders` | the top level, `orders` selected |
| `#in=orders&c=orders.api` | the inside of `orders`, `orders.api` selected |
| `#view=checkout` | the view with id `checkout` |
| `#c=orders.api&trace=down` | everything `orders.api` reaches: `down` what it calls, `up` what calls it, or `both` |

`in` is the component whose inside is open; select a nested component there.

## Documents stored in Archer

When the architecture lives in Archer instead of in this repository, use
Archer's MCP server. Connect it once and sign in in the browser it opens:
`claude mcp add --transport http archer https://tryarcher.dev/mcp` in Claude
Code; https://tryarcher.dev/docs/mcp for other clients. Then:

- `get_guide` once, before your first write.
- `get_project`, edit the source, `update_project` with a `summary`. For one
  component of a large document: `get_outline`, `get_part`, `update_part`.
- If `get_project` returns `repository.path`, the document is stored in that
  file: edit the file in its repository instead.

A file linked in `archer.json` is a copy of its project: `archer pull <file>
--force` before you edit, `archer push <file> -m "<why>"` after. Both need
`archer login`.
