# Archer — Product Spec v1 (Draft)

A web-based architecture canvas that compiles to Archer (see `language-spec.md`).
Excalidraw's feel, real technology components, strict connections, and a one-click
handoff of the whole architecture to a coding agent as code + image.

This is the v1 spec, kept as written. What shipped after it, the views above all
(flows and data models), is in [Since v1](#since-v1) at the end.

## Positioning (from research, Sept 2026)

No existing tool combines: free drag-and-drop canvas whose state round-trips through a
text file, a semantic component model with strict connection rules, drill-down into
validated payloads, and diagram-as-agent-spec as the core loop. Closest competitor is
Eraser.io, which overlaps on surface (canvas feel, icons, DSL, MCP) but not substance:
its DSL carries no structured data or positions, typos auto-create phantom nodes, drag
edits are a fragile overlay, and its Git sync exports PNGs, not code. Our durable
differences are architectural for them: file-as-source-of-truth, strict validation,
payloads-in-nodes, positions-in-file (quarantined), and the diagram→spec→agent
direction (theirs is code→diagram documentation).

## v1 scope

**In:** solo use (accounts, but no sharing/multiplayer), one `.arch` document per
canvas, cloud-stored; curated component catalog + user-defined components; typed and
untyped components and connections; planes (titled regions that group components on
the canvas) and nesting to any depth, opened by drilling in; detail panel with description + validated payloads; live code view; copy
code / copy-as-prompt / PNG export; paste-in of external `.arch` text with grid
auto-layout.

**Out (explicitly):** multiplayer/sharing, codebase sync, per-technology payload
validation (real SQL linting etc.), concurrent human+agent editing/merging, multi-file
documents, MCP server for the app itself (fast-follow after v1).

## Stack

- **Frontend:** Next.js (App Router) on **Vercel**, canvas built on **React Flow**
  (`@xyflow/react`), snap-to-grid.
- **Backend/storage/auth:** **Convex** — documents, user component libraries, auth
  (Convex Auth). The `.arch` source text is the stored artifact; Convex holds it plus
  denormalized metadata (title, updated-at, thumbnail).
- **Language tooling:** `packages/lang` — a pure-TypeScript package with zero React/
  Convex dependencies: parser → AST, validator (error codes from the spec §8),
  formatter (canonical form), auto-layout engine, agent-export compiler. Runs in the
  browser and in tests; usable later by a CLI/MCP server unchanged.
- Monorepo: `apps/web` + `packages/lang` + `packages/catalog` (the curated type
  catalog: ids, names, icons).

## Core loop (the product in one paragraph)

Drag components from the palette (or press `/` to search the catalog) onto a gridded
canvas. Drag arrows between them — an arrow released over empty canvas snaps back;
dangling connections cannot exist. Click a component to open its detail panel:
description, payloads (JSON/YAML/table/markdown, validated live), type. Group
components by putting them on a plane, a titled region like "Frontend" or "AWS"; nest
one component in another by dropping it there, and double-click any component to open
it and work on its parts. Every edit rewrites the `.arch` file
(debounced), and the code view updates live; edits in the code view re-render the
canvas (auto-layouting anything without a layout entry). When ready: **Copy for
agent** (canonical code with its layout, spec header prepended) and **Export PNG**
(current view), paste both into Claude Code / Cursor.

## Key screens & components

1. **Canvas** — React Flow: custom node types (components drawn in their shape with
   the type's icon, and a count badge when they hold components; planes as titled
   regions with their type's icon in the title bar), custom edge with type chip +
   label (shown while the edge or a component it connects is hovered or selected),
   grid snap, pan/zoom, drill-in navigation (breadcrumb trail inside a component,
   with the outside components it connects to along the sides).
2. **Palette** — curated catalog grouped by namespace (AWS, Vercel, databases, …),
   search, plus "My components"; drag-to-place.
3. **Detail panel** (right side) — display name, id (read-only), type picker,
   description editor, payload editors with format tabs and live validation state.
4. **Code view** — toggleable split pane; read/write; parse errors and validation
   diagnostics inline with codes (`E101` …); document-level valid/invalid badge.
5. **Export bar** — Copy code · Copy for agent · Export PNG.
6. **Home** — document list (Convex), new/rename/delete.

## Editing model

- File is source of truth; canvas edits compile to file edits through one internal
  mutation path (edit → AST transform → format → save → re-render). No separate
  canvas state that can drift.
- One editor at a time (v1): last-write-wins on the stored text, no merging.
- Auto-layout: deterministic layered layout on the grid — connections flow left to
  right with few crossings and straight edges, planes wrap what's on them. Each canvas
  (the top level and every component's inside) is laid out on its own. A document
  with no positions is arranged from scratch; otherwise existing positions are kept,
  new components are placed next to what they connect to, and a plane that has to
  grow nudges aside what it would overlap. The result is persisted. "Re-layout"
  re-runs it on the selection, the current level, or the whole document.
- Selection: click, shift/⌘-click to add or remove, shift-drag on empty canvas to
  box-select, ⌘A for the current level. Dragging any selected component moves them
  all (one undo step); arrow keys nudge by a grid cell (shift: four).
- Clipboard: ⌘C/⌘X copy the selected components as `.arch` text (subtrees plus the
  connections between them), so they paste into another document, the code view or
  an agent; ⌘V pastes any `.arch` text, header or not, at the pointer (inside the
  plane under it); ⌘D duplicates next to the originals.
- Structure: ⌘G puts the selection on a new plane sized around it, and "Nest in a
  new component" wraps it in a component instead; dropping components on a component
  nests them in it, "Move out" lifts them back out; "Add nested component" opens any
  component with a new one inside; a component with parts can become a plane, but a
  plane never collapses into a component: it stays an open region; dragging either
  end of a selected connection re-points it; the selected component resizes from
  its handles (planes from the right and bottom, so what's on them stays put).
- Right-click menus on components, connections and empty canvas; ⌘K runs commands,
  finds components and adds new ones; ⌘F finds a component anywhere in the document
  and brings it into view, opening the components it's inside as needed.

## Build order (each stage independently useful)

1. **`packages/lang`** — parser, validator, formatter, agent-export, auto-layout, with
   a big fixture test suite. The language works before the app exists.
2. **Read-only web renderer** — paste/import `.arch`, see the canvas, export PNG.
3. **Editable canvas** — palette, drag/drop, arrows with snap-back, detail panel,
   nesting/drill-in, live code view. Convex persistence + auth.
4. **Polish + catalog depth** — top ~50 catalog types with icons, custom components,
   copy-as-prompt header tuning against real agent runs (dogfood: spec this app's own
   next features in it).

## Success criteria for v1

Design a real system on the canvas in <15 minutes, hit Copy for agent, paste into
Claude Code, and the agent scaffolds a project whose structure matches the diagram —
including the schema from the Postgres node's payload — without asking clarifying
questions the diagram already answers.

## Since v1

Most of what the v1 scope left out has shipped: sharing and team workspaces, the hosted MCP server and the CLI, documents
over several files, and repo sync with pull-request walkthroughs (`mcp.md`, `cli.md`,
`repo-sync.md`). The largest addition to the product itself is **views**.

### Views: flows and data models

The architecture says who talks to whom. A view says something else about the same
components, in the same document (language spec §6). There are two kinds, and a view
is a place, not a tab: the header's view switcher moves between the architecture and
every view.

**Flows.** A flow is the one behavioural view: a scenario walked step by step. It
replaces three diagrams people would otherwise draw separately (a sequence diagram, an
activity diagram, a state machine) with one, because they describe the same thing at
different zoom levels. It is deliberately not UML:

- Its nodes are `start`, `step`, `decision`, `state`, `end` and `note`. Each can be
  done by a component (`in <path>`), and is drawn as a card carrying that component's
  icon and color, so who does what is on every card and a flow needs no lanes.
- Its arrows are "then" (a call between two components), a reply, an async hand-off
  and a tie for notes, each with an optional connection type and label. A `group`
  frames the nodes of one phase.
- A hand-off between two components must travel on a connection (`W307`), so a flow
  can't describe a path the architecture doesn't have.
- It is arranged automatically, top to bottom along the path written first, with the
  alternatives branching to the right. A node someone drags keeps its place.

The flow canvas is edited by hand as well as in code: drag nodes, pull an arrow from a
node onto another node (a new arrow) or onto empty canvas (a new step, joined),
double-click to rename, Tab for the next step, and a toolbar for each kind of node,
groups and Tidy. The inspector edits the selected node, arrow or group, and offers to
add the connection a hand-off is missing.

**Playing a flow.** Play walks the flow from its start one node at a time, on the
flow's own canvas. A single bar holds back, play/pause, next, the current step and
close; where several arrows lead on, a "Which way?" list lets the reader choose. The
current node is outlined, the way it came stays lit and the rest fades: color and
opacity only, nothing moves.

**Data models.** An `entities` view is a store's data model: entities, their fields
and the references between them, drawn as tables on their own canvas.

Views draw the same way everywhere: in the editor, on share pages, in the docs'
examples and as server-rendered SVGs (`/share/<slug>/image.svg?view=<id>`, the MCP
tool `render_project` with `view`).
