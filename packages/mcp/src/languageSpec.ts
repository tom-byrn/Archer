// Generated from docs/language-spec.md — keep in sync when the spec changes.
export const LANGUAGE_SPEC = `# Archer — Language Specification

Archer is a textual language for describing software architecture. An \`.arch\` file is
the **single source of truth** for an architecture document: the canvas renders it, edits
on the canvas compile back into it, and it is handed to coding agents, with a short
reading guide, as an implementation spec.

## 1. Design principles

1. **Agent-first.** The primary readers and writers of raw Archer are AI coding agents.
   Humans interact through the canvas. Syntax choices favor unambiguous parsing and
   generation over hand-writing ergonomics, but the language stays Mermaid-adjacent and
   skimmable.
2. **The file is the truth.** The canvas is a view. Every canvas edit is a file edit.
3. **Semantics and presentation are quarantined from each other.** Everything an agent
   needs to build lives in the semantic sections. Everything about pixels lives in the
   \`layout\` block, which is machine-managed. Agent exports include it so the agent sees
   the diagram the author drew, but it is never architecture: agents MAY read it for
   context, MUST NOT implement anything from it, and SHOULD NOT write it unless asked
   to arrange the diagram. Two things outside it are there for readers, but belong to
   the document in every view, so agents write them like any other field: a
   component's \`shape\`, \`icon\` and \`color\` (§3.3) say what a thing *is* at a glance (a
   cylinder is a store, a person is a user), and planes (§3.4) say which things belong together (a
   frontend and a backend, a cloud account, a network).
4. **Strict references, permissive semantics.** Every reference must resolve — a
   connection to an undeclared component is a validation error, never an auto-created
   node (deliberately the opposite of Eraser's parser). But the language imposes no
   compatibility rules: any component may connect to any component, types are optional,
   and untyped generic boxes are first-class.
5. **Structured where it pays, freeform where it doesn't.** JSON, YAML, and table
   payloads are syntactically validated. Markdown payloads are freeform. Per-technology
   validation (e.g. linting a Postgres node's schema as real DDL) is deferred to a later
   version.

## 2. File structure

An \`.arch\` file has up to five sections, in this order:

\`\`\`
arch "Title" v0.2          # 1. header (required)

component ...              # 2. declarations: components and planes (the tree)
plane ...

a -> b ...                 # 3. connection declarations

flow ... { ... }           # 4. views: flows (§6.1) and data models (§6.2)
entities ... { ... }

layout { ... }             # 5. presentation (machine-managed, optional)
\`\`\`

- Encoding is UTF-8. Comments run from \`#\` to end of line (outside strings and payload
  fences).
- Section order is enforced by the formatter, not the parser: connections may appear
  interleaved with components in input, but the canonical form (what the app saves)
  always groups them as above.

### 2.1 Header

\`\`\`
arch "Acme Platform" v0.2
\`\`\`

\`v0.2\` is the **spec version** the file targets. Parsers refuse files with a major
version they don't understand.

### 2.2 Several files

A document can keep the inside of a component in a file of its own, so a large
architecture is spread across the codebase, each part next to the code it
describes:

\`\`\`
component billing "Billing" @service {
  color violet
  use "./services/billing/billing.arch"
}

import "./services/search/search.arch" as search
\`\`\`

- \`use "<file>"\` in a component's body says its inside — its components, planes, the
  connections between them and the views about them — is in that file. The component
  itself (id, name, type, shape, icon, color, \`desc\`, \`src\`, payloads) stays where it is
  declared, and declares nothing inside itself there (\`E404\`).
- \`import "<file>" as <id>\` is shorthand for a component whose whole definition is the
  file: \`component <id> { use "<file>" }\`, its display name the file's title. It can
  appear wherever a \`component\` can.
- The file is an ordinary \`.arch\` document (header, declarations, connections, views; no
  \`layout\` block, positions stay with the canvas). Its top level is the component's
  inside, and its paths are relative to it: \`checkout -> ledger\` in
  \`billing.arch\` is \`billing.checkout -> billing.ledger\` in the whole document. It can
  use files of its own.
- **Paths never change.** \`billing.ledger\` is the same path whether \`billing\`'s inside is
  in its own file or not, so views, connections and agents never need to know.
- **Each connection and view lives in the deepest file that holds all of it.** A
  connection between \`billing.ledger\` and \`db\` belongs to the file that declares both
  \`billing\` and \`db\`; the formatter and every tool that writes files put it there.
  A file only reaches down (into the files it uses), never up.
- Paths are relative to the file that names them (\`./\`, \`../\`), and stay inside the
  folder of the root file (the repository) (\`E405\`). A file describes one component
  (\`E403\`), files can't use each other in a loop (\`E402\`), and a file that's named must
  exist (\`E401\`).

Each file validates on its own (\`archer check\` reports every problem in the file it is
in). Tools that work on the whole document (the canvas, MCP) put the files together: a
component that uses a file then carries its contents inline as well as its \`use\`, so the
contents can be written back where they came from.

## 3. Components

\`\`\`
component <id> ["Display Name"] [@<type>] [{ <body> }]
\`\`\`

- \`<id>\` — required. \`snake_case\` (\`[a-z][a-z0-9_]*\`), unique **within its parent scope**
  (like keys in a JSON object). IDs are stable identity: renaming a display name never
  changes an id.
- \`"Display Name"\` — optional quoted string shown on the canvas. Defaults to the id.
- \`@<type>\` — optional type tag (see §5). Untyped components render as generic
  boxes/shapes and are fully valid.
- Body — optional \`{ ... }\` block containing, in any mix:
  - \`shape <name>\` — how the canvas draws the component: \`cylinder\`, \`cloud\`, \`person\`,
    \`robot\`, … (§3.3). At most one per component (a second one is error \`E004\`).
    Without one, a component is a box.
  - \`icon <name>\` — the icon the component shows: \`database\`, \`shopping_cart\`,
    \`credit_card\`, … (§3.3). At most one per component (a second one is error \`E004\`).
    Without one, a typed component shows its type's icon and an untyped one shows none.
  - \`color <name>\` or \`color "#rrggbb"\` — the color the component is drawn in: \`blue\`,
    \`green\`, \`rose\`, … or any hex color (§3.3). At most one per component (a second one
    is error \`E004\`). Without one, a component takes its type's color.
  - \`desc "..."\` — human-readable description (shown in the detail view). One per
    component. Multiline via triple quotes: \`desc """ ... """\`.
  - \`src "..."\` — where the component lives in code: a repo-relative path to a
    file or a folder (\`apps/api/src/billing\`, \`apps/api/src/billing/invoices.ts\`)
    or a URL. Single-line string only. A component that lives in several places
    has one \`src\` line for each, kept in the order written. Agents start here when
    implementing or verifying the component; the app renders each one as a link.
    Cite only where the component itself is implemented — its entry points, its
    own folder — not every file it touches: shared helpers, UI primitives (a table
    or button component), imported libraries and utilities it merely uses are not
    sources for it. Prefer one folder over listing the files inside it; a few \`src\`
    lines is normal, a dozen means the component is too broad or the list too
    detailed.
  - Child \`component\` declarations — any component can hold components, arbitrarily
    deep, with JSON-object nesting semantics (§3.1).
  - Child \`plane\` declarations — regions on the component's own canvas (§3.4).
  - \`use "<file>"\` — its inside is kept in another file (§2.2). At most one.
  - Payload blocks (§4).

### 3.1 Nesting and paths

Components form a tree. A component is referenced by its **dot-path from the root**:

\`\`\`
component orders "Orders" @service {
  component api "Orders API" @service
  component db "Orders DB" @postgres
}

component web "Web App" @vercel.nextjs

web -> orders.api @http
orders.api -> orders.db @sql
\`\`\`

Nesting is containment: the nested components are parts of the one that holds them.
Any component can hold components, at any depth, and each one's inside is a canvas of
its own:

- On the canvas where it sits, a component with nested components is one box, with a
  count of what's inside. **Opening** it (drilling down) shows its parts on a canvas of
  their own, with the outside components they connect to drawn along the sides.
- A connection is drawn on every canvas that shows both ends. Where a nested end isn't
  visible, the arrow goes to the component that holds it: at the top level above,
  \`web -> orders.api\` is an arrow from Web App into Orders.
- A connection can join a nested component (\`orders.api\`) or the whole component
  (\`web -> orders\`) — say whichever is true.

Nesting is for parts that belong to a thing: a service's API and database, a cluster's
services. To group things only to show where they are (a frontend and a backend, a
cloud account, a network), use a plane (§3.4): it draws a region around them, keeps
them all on one canvas and doesn't change their paths.

### 3.2 Example

\`\`\`
component db "Primary Postgres" @postgres {
  shape cylinder
  desc "Single Postgres instance holding all app data. Row-level security on."

  component users_table "users" @postgres.table {
    schema table \`\`\`
    | column     | type        | notes           |
    | ---------- | ----------- | --------------- |
    | id         | uuid        | pk              |
    | email      | text        | unique          |
    | team_id    | uuid        | fk -> teams.id  |
    \`\`\`
  }
}
\`\`\`

Granularity is the author's choice: one \`@postgres\` node with a schema payload, or
individual \`@postgres.table\` children, or both.

### 3.3 Shapes

A component is drawn as a box unless its body names a shape:

\`\`\`
component db "Orders" @postgres {
  shape cylinder
  desc "Every order and its line items."
}

component support "Support Agent" @agent {
  shape robot
}

component nightly "Nightly Export" @worker {
  shape clock
}
\`\`\`

The shapes, in the groups the editor's pickers show them in:

| group                  | shape           | usually stands for                               |
| ---------------------- | --------------- | ------------------------------------------------ |
| Basic                  | \`box\`           | anything (the default)                           |
|                        | \`pill\`          | starts, ends and states                          |
|                        | \`circle\`        | events, triggers and endpoints                   |
|                        | \`diamond\`       | decisions and routing                            |
|                        | \`hexagon\`       | services and processing steps                    |
|                        | \`parallelogram\` | inputs, outputs and data                         |
|                        | \`chevron\`       | steps and pipeline stages                        |
|                        | \`subroutine\`    | functions and subprocesses                       |
|                        | \`note\`          | notes and annotations                            |
| People                 | \`person\`        | users, customers and roles                       |
|                        | \`people\`        | teams, groups and audiences                      |
|                        | \`robot\`         | AI agents, bots and automations                  |
|                        | \`building\`      | companies, partners and on-prem sites            |
| Apps & devices         | \`browser\`       | web apps and sites                               |
|                        | \`phone\`         | mobile apps, tablets and devices                 |
|                        | \`desktop\`       | desktop apps, consoles and workstations          |
|                        | \`laptop\`        | laptops and developer machines                   |
|                        | \`terminal\`      | CLIs, shells and scripts                         |
|                        | \`chip\`          | hardware, IoT and embedded devices               |
| Network & security     | \`cloud\`         | cloud providers, external services, the internet |
|                        | \`globe\`         | the web, DNS, CDNs and regions                   |
|                        | \`firewall\`      | firewalls, WAFs and network boundaries           |
|                        | \`shield\`        | security, guardrails and policies                |
|                        | \`lock\`          | auth, secrets and encryption                     |
| Compute                | \`server\`        | servers, hosts and VMs                           |
|                        | \`stack\`         | replicas, pools and fleets                       |
|                        | \`cube\`          | containers, pods and build artifacts             |
|                        | \`module\`        | modules, libraries and packages                  |
|                        | \`gear\`          | workers, jobs and background tasks               |
|                        | \`clock\`         | schedulers, cron jobs and timers                 |
|                        | \`puzzle\`        | plugins, extensions and integrations             |
|                        | \`brain\`         | AI models, LLMs and ML                           |
| Data & storage         | \`cylinder\`      | databases and other stores                       |
|                        | \`bucket\`        | object storage and blobs                         |
|                        | \`table\`         | tables, datasets and spreadsheets                |
|                        | \`memory\`        | caches and in-memory stores                      |
|                        | \`archive\`       | backups, archives and cold storage               |
|                        | \`document\`      | files, reports and specs                         |
|                        | \`folder\`        | file shares and directories                      |
|                        | \`book\`          | docs, wikis and knowledge bases                  |
|                        | \`search\`        | search engines and indexes                       |
|                        | \`funnel\`        | filters, pipelines and ETL                       |
| Messaging & monitoring | \`queue\`         | queues, streams and logs                         |
|                        | \`envelope\`      | email, inboxes and messages                      |
|                        | \`chat\`          | chat, SMS and conversations                      |
|                        | \`bell\`          | alerts, notifications and on-call                |
|                        | \`gauge\`         | metrics, monitoring and SLOs                     |

- A shape is independent of the type: the type still picks the icon and color drawn
  inside it, and any shape goes with any type (or none).
- The shape fills the component's box, whatever its size, and a component with nested
  components keeps its shape. Planes have no shape.
- A shape is a hint for readers, never a requirement: it doesn't change what a component
  is, and agents implementing a document may ignore it.
- A name the language doesn't know is a warning (\`W304\`), not an error, and the component
  is drawn as a box, so files stay readable by tools that predate a newer shape.

#### Icons

A component shows its type's icon (or the product's logo), and an untyped component shows
none, unless its body names an icon:

\`\`\`
component cart "Cart" {
  icon shopping_cart
}

component ledger "Ledger" @postgres {
  shape cylinder
  icon receipt
}
\`\`\`

- Icons are [Phosphor](https://phosphoricons.com) icons, by name in snake case
  (\`shopping_cart\`, \`user_circle\`, \`git_pull_request\`), plus the names of the catalog's own
  icons (\`database\`, \`server\`, \`queue\`, …). Where a catalog icon is a Phosphor icon under
  another name, both names work (\`server\` and \`hard_drives\`). The MCP tool \`list_types\`
  lists every icon, in the groups the editor's picker shows them in.
- An icon replaces the type's icon (or logo), in the type's color; any icon goes with any
  type and any shape. Planes have no icon.
- Like a shape, an icon is a hint for readers: agents implementing a document may ignore it.
- A name the tools don't know is a warning (\`W305\`), and the component is drawn as if it
  had no icon.

#### Colors

A component is drawn in its type's color (slate for an untyped one) unless its body names
a color: one of the palette's, by name, or any color as a \`"#rrggbb"\` string.

\`\`\`
component checkout "Checkout" {
  icon shopping_cart
  color green
}

component legacy "Legacy Billing" @service {
  color "#b45309"
}
\`\`\`

- The palette, in the order the editor's picker shows it: \`red\`, \`orange\`, \`amber\`,
  \`yellow\`, \`lime\`, \`green\`, \`emerald\`, \`teal\`, \`cyan\`, \`sky\`, \`blue\`, \`indigo\`,
  \`violet\`, \`purple\`, \`fuchsia\`, \`pink\`, \`rose\`, \`slate\`.
- A color replaces the type's: the icon is drawn in it, and the component's card or
  shape takes a tint of it. A product's logo keeps its own colors. Planes have no color.
- Like a shape, a color is a hint for readers: agents implementing a document may
  ignore it. Use it to group or highlight (new, deprecated, owned by one team), not
  to carry meaning a \`desc\` should state.
- A name the language doesn't know, or a string that isn't \`#rrggbb\`, is a warning
  (\`W306\`), and the component is drawn as if it had no color.

### 3.4 Planes

\`\`\`
plane <id> ["Display Name"] [@<type>] [{ <body> }]
\`\`\`

A plane is a titled region of a canvas: a background drawn behind the components
declared in its body. It's there for readers, to show at a glance what belongs
together:

\`\`\`
plane frontend "Frontend" {
  component web "Web App" @vercel.nextjs
  component mobile "Mobile App" @mobile
}

plane cloud "AWS" @aws {
  desc "One account, one region."
  component api "API" @aws.api_gateway
  plane vpc "VPC" @aws.vpc {
    component db "Postgres" @aws.rds
  }
}

api -> db @sql
mobile -> api @http
web -> api @http
\`\`\`

- The body holds, in any mix: a \`desc\`, \`component\` declarations (the components on the
  plane) and \`plane\` declarations (regions inside it, like the VPC above). No \`shape\`,
  \`icon\`, \`color\`, \`src\` or payloads. An empty plane is valid.
- A \`@type\` resolves against the catalog like a component's (§5) and is drawn in the
  plane's title bar: a cloud account, a region, a network, a cluster.
- **Transparent to paths.** A component on a plane keeps its path — \`api\` and \`db\`
  above, not \`cloud.api\` — so moving a component onto a plane, off it or to another one
  never changes a connection. A plane's own path is its scope's path plus its id
  (\`vpc\`), which layout entries and tools use; plane ids share their scope with
  component ids (\`E002\`).
- **Never an endpoint.** Connections join components; one that names a plane is \`E101\`.
  Connect the components on it or, if the group really is one thing other things talk
  to, make it a component and nest its parts (§3.1).
- **Every canvas can have planes.** A plane in a component's body is a region on that
  component's own canvas, and the components on it are still that component's children
  (\`orders.api\` when \`api\` sits on a plane inside \`orders\`).
- The canonical form keeps components in the order they were declared, and writes each
  plane where its first component comes, with the components on it in its body.

## 4. Payload blocks

Payloads attach structured or freeform data to a component — or to a connection (§6):

\`\`\`\`
<name> <format> \`\`\`
<content>
\`\`\`
\`\`\`\`

- \`<name>\` — snake_case identifier, unique per owner (\`schema\`, \`env\`, \`endpoints\`,
  \`notes\`, \`message\`, …). Names are free, except the body keywords (\`component\`,
  \`plane\`, \`desc\`, \`src\`, \`shape\`, \`icon\`, \`color\`); they exist so agents and the detail view can refer
  to a payload by role.
- \`<format>\` — one of:

  | format     | validation                                        |
  | ---------- | ------------------------------------------------- |
  | \`json\`     | must parse as JSON                                |
  | \`yaml\`     | must parse as YAML                                |
  | \`table\`    | must parse as a GitHub-flavored Markdown table    |
  | \`markdown\` | none — freeform text                              |

- Content is fenced with triple backticks. A fence inside content is escaped by using a
  longer fence on the payload (same rule as Markdown).
- Validation failures in \`json\` / \`yaml\` / \`table\` payloads are **errors**: the document
  still renders, but is marked invalid and won't compile to an agent export until fixed.
- Later versions add per-technology validation (e.g. \`sql\` format checked as real DDL);
  this one deliberately does not.

## 5. Types

A type tag connects a component, plane or connection to the **catalog** — the curated library
of vendor-neutral building blocks (\`@load_balancer\`, \`@rate_limiter\`, \`@cdn\`, \`@queue\`,
\`@database\`, …) and real technologies, plus the user's saved custom types.

- Syntax: \`@namespace.name\` or \`@name\` (e.g. \`@aws.s3\`, \`@aws.lambda\`, \`@postgres\`,
  \`@vercel\`, \`@vercel.functions\`, \`@redis\`, \`@stripe\`).
- A type resolves against the catalog to an icon, a display style, and (later) detail
  templates. An **unresolved type is a warning, not an error** — the component renders
  generic, and the file still compiles. This keeps files portable between workspaces
  with different custom libraries.
- Types carry no compatibility rules: nothing constrains what may connect to what.
- Abstract and concrete components mix freely — \`component auth "Auth Service"\` (your
  own code, untyped or typed with something like \`@service\`) can sit beside
  \`component cognito @aws.cognito\`.
- Custom types are defined in the app (component library UI) and referenced from files
  by tag; there are no in-file type definitions yet.

### 5.1 Initial connection-type library

\`@http\` \`@grpc\` \`@graphql\` \`@ws\` \`@sse\` \`@webrtc\` \`@tcp\` \`@udp\` \`@sql\` \`@queue\` \`@event\`
\`@stream\` \`@mqtt\` \`@webhook\` \`@cdc\` \`@auth\` \`@reads\` \`@writes\` \`@replicates\` \`@triggers\`
\`@deploys\` \`@contains\` \`@depends\` \`@mcp\` \`@a2a\` — plus user-defined. All optional.
\`@mcp\` is an agent calling an MCP server (Model Context Protocol); \`@a2a\` is one agent
calling another (Agent2Agent protocol).

## 6. Connections

\`\`\`
<source-path> <arrow> <target-path> [@<type>] [: "label"] [{ <payload>… }]
\`\`\`

Arrows:

| arrow  | meaning        |
| ------ | -------------- |
| \`->\`   | directed       |
| \`<->\`  | bidirectional  |
| \`--\`   | undirected     |

Examples:

\`\`\`\`
web -> orders.api @http : "REST, cookie session"
orders.api -> orders.db @sql
orders.api <-> cache @redis_protocol
billing -- stripe

orders.api -> order_events @queue : "order placed" {
  message json \`\`\`
  { "order_id": "uuid", "total_cents": "int", "placed_at": "timestamp" }
  \`\`\`
}
\`\`\`\`

Rules:

- **Both endpoints MUST resolve to declared components.** An unresolved endpoint is a
  hard validation error (\`E101\`), and so is a plane (§3.4). Nothing is ever
  auto-created.
- \`@type\` and label are optional and independent.
- **Connection payloads.** An optional \`{ … }\` body holds payload blocks (§4) describing
  what travels on the edge: a message schema on a \`@queue\`, a request/response shape on
  an \`@http\` call, the event names on an \`@event\` bus. The body may contain only
  payloads — no \`desc\` (use the label), no nested components. Payload names are unique
  per connection (\`E003\`) and \`json\` / \`yaml\` / \`table\` content is validated (\`E201\`),
  exactly as on components.
- Duplicate connections (same endpoints, arrow, type, and label) are a warning.
  Payloads are not part of a connection's identity: two connections that differ only in
  payloads are still duplicates.
- Connections between any two components in the tree are allowed, including across
  nesting boundaries and between a parent and its own descendant. Planes don't affect
  them.
- Canonical form sorts connections by source path, then target path — so compiled
  output is deterministic and diffs are clean. Connections carry no ordering: the order
  things happen in belongs to flows (§6.1). A connection with payloads is written as a
  multi-line block separated from its neighbours by a blank line; the sort order is
  unaffected.

### 6.1 Flows

Connections say who talks to whom. A **flow** says what happens: one scenario, step by
step, from what sets it off to how it ends. It is the one view for behavior. A request
followed call by call, a process with its decisions, the statuses an order moves through:
each is a flow, written with the same six kinds of node and four arrows.

Every node names the component that does it, so a flow is made of the architecture's own
parts and can't drift from it. The editor draws a flow as cards joined by arrows and
plays it, one step at a time.

\`\`\`\`
arch "Online Store" v0.2

component storefront "Storefront" @vercel.nextjs

component checkout "Checkout" @service

component stripe "Stripe" @stripe

component db "Orders DB" @postgres {
  shape cylinder
}

component email "Email" @resend

checkout -> db @sql
checkout -> email @queue : "receipts"
checkout -> stripe @http : "charge"
storefront -> checkout @http : "place order"

flow place_order "Place an order" {
  start pay "Shopper clicks Pay" in storefront
  step create "Create the order" in checkout
  group payment "Payment" {
    step charge "Charge the card" in stripe {
      icon credit_card
      desc "Idempotent on the order id."
    }
    decision paid "Paid?" in checkout
    state awaiting "Awaiting the bank" in stripe
  }
  step confirm "Mark the order paid" in checkout
  step receipt "Send the receipt" in email
  end placed "Order placed" in storefront {
    color green
  }
  end failed "Checkout failed" in storefront {
    color red
  }
  note retries "Retries reuse the same payment intent."

  pay -> create @http : "POST /orders"
  create -> charge @http : "create payment intent"
  charge --> paid : "result"
  paid -> awaiting : "needs 3-D Secure"
  awaiting --> paid : "bank answered"
  paid -> confirm : "yes"
  confirm ~> receipt @queue : "order paid"
  confirm --> placed : "201 Created"
  paid --> failed : "no"
  retries -- charge
}
\`\`\`\`

Read it top to bottom: the shopper clicks Pay in the storefront, Checkout creates the
order and asks Stripe to charge the card, and Stripe's result comes back to a decision.
If the bank wants 3-D Secure the payment waits, then the question is asked again. A paid
order is marked paid, the receipt is queued without anyone waiting for it, and the
storefront gets its answer. A failed one ends the other way.

\`\`\`
flow <id> ["Name"] { <nodes and groups> <arrows> }
\`\`\`

A flow's id is snake_case and unique among the document's views (\`E002\`); the name is
what the editor shows. Inside, the nodes come first and the arrows after them.

#### Nodes

\`\`\`
<kind> <id> ["Name"] [in <path>] [{ <body> }]
\`\`\`

| kind       | what it is                                                                 |
| ---------- | -------------------------------------------------------------------------- |
| \`start\`    | what sets the flow off: a click, a request, a webhook, a timer             |
| \`step\`     | something a component does                                                 |
| \`decision\` | a question; each arrow out of it is an answer, named by the arrow's label  |
| \`state\`    | something that *is* for a while: a status a thing rests in until an event moves it on |
| \`end\`      | an outcome; a flow can have several                                        |
| \`note\`     | a remark for readers, tied with \`--\` to the node it is about               |

- \`<id>\` is snake_case and unique among the flow's nodes and groups (\`E002\`). Arrows
  name nodes by it.
- \`"Name"\` is what the node says on the diagram, so write it as a reader would say it:
  "Charge the card", "Paid?", "Awaiting the bank". Without one a node shows its id (a
  \`start\` shows "Start", an \`end\` "End"). A note's name is its text.
- \`in <path>\` names the component that does the step, asks the question or holds the
  state. It resolves like a connection's end (\`E101\`; never a plane), and it names the
  most specific component that is true: \`in checkout.api\`, not \`in checkout\`, when the
  API is what does it. It is optional: a node without one is done by nobody in the
  document (a person making up their mind, something outside the system).
- The body is optional and holds any of \`icon <name>\`, \`color <name>\` (or
  \`color "#rrggbb"\`) and \`desc "..."\`, each at most once (\`E004\`), with the names and
  warnings of a component's (§3.3: \`W305\`, \`W306\`). A node takes its component's icon and
  color, so set them only to say something the component doesn't: \`color red\` on the
  end where things failed, \`icon credit_card\` on the step that takes the money.
- The name, \`in\` and the opening \`{\` are on the node's own line.

There is no separate state machine. The life of a thing is a flow of \`state\` nodes \`in\`
the store that holds it, and the arrows' labels are the events that move it on:

\`\`\`\`
flow order_status "Order status" {
  start placed "Order placed" in checkout
  state pending "Pending payment" in db
  state paid "Paid" in db
  state shipped "Shipped" in db
  end delivered "Delivered" in db {
    color green
  }
  end cancelled "Cancelled" in db {
    color red
  }

  placed -> pending @sql : "INSERT order"
  pending -> paid : "payment captured"
  pending -> cancelled : "payment failed"
  paid -> shipped : "label printed"
  paid -> cancelled : "refunded"
  shipped -> delivered : "courier confirms"
}
\`\`\`\`

#### Groups

\`\`\`
group <id> ["Name"] { <nodes> }
\`\`\`

A group is a titled region around some of a flow's nodes: a phase, a transaction, the
body of a retry loop. It is for readers only, like a plane on the canvas (§3.4).

- Its body holds nodes, nothing else. Groups don't nest, and arrows are written after
  the nodes, never inside a group.
- A group's id shares the flow's node ids (\`E002\`), but an arrow never ends on a group
  (\`E102\`): point it at a node inside.
- A node belongs to at most one group. Arrows cross a group's edge freely.

#### Arrows

\`\`\`
<node> <arrow> <node> [@<type>] [: "label"]
\`\`\`

| arrow     | reads as            | use it for                                                        |
| --------- | ------------------- | ----------------------------------------------------------------- |
| \`a -> b\`  | then                | what happens next; between two components it is a call, and \`a\`'s component waits for \`b\`'s |
| \`b --> a\` | back with an answer | a reply or a return, drawn dashed                                 |
| \`a ~> b\`  | without waiting     | an event, a queued job, fire-and-forget: \`a\`'s component carries on |
| \`a -- b\`  | tied to             | a note's tether, an association; never followed                   |

- Both ends are ids of nodes in this flow (\`E102\`). Not component paths: give a node its
  component with \`in\`, then join the nodes. \`<->\` is not a flow arrow.
- \`@type\` is a connection type (§5.1; \`W301\` when unknown) and says how the hand-off is
  made: \`@http\`, \`@sql\`, \`@queue\`. The label says what is sent or why this arrow is
  taken: the request, the answer to a decision, the event that leaves a state.
- Any number of arrows can leave a node. Out of a \`decision\` they are its answers, and
  one of them happens. Out of a \`step\` they are everything it sets off: above, \`confirm\`
  queues the receipt and answers the storefront.
- A reply goes to the node where the caller carries on. Give that its own node (a
  \`step\`, a \`decision\`, an \`end\`) so the flow keeps moving forward, as \`charge --> paid\`
  does above.
- A loop is an arrow back to an earlier node. Label it with why: "retry", "next page",
  "bank answered".

A request followed call by call uses nothing else. Each component's part is a step, each
call an arrow, each answer a reply:

\`\`\`\`
flow track "Track an order" {
  start open "Opens the order page" in storefront
  step load "Load the order" in checkout
  step read "Read the order and its lines" in db
  step render "Work out the delivery estimate" in checkout
  end shown "Status on screen" in storefront

  open -> load @http : "GET /orders/:id"
  load -> read @sql : "SELECT order"
  read --> render : "rows"
  render --> shown : "200 OK"
}
\`\`\`\`

#### Hand-offs

An arrow whose two nodes are done by different components is a **hand-off**: the work
passes from one component to the other. A hand-off travels on a connection, so the
architecture always shows every path a flow takes. One with no connection to travel on is
a warning (\`W307\`):

\`\`\`
W307 Flow 'place_order', step 7: 'confirm' hands over to 'receipt', from checkout to
     email, but no connection joins them. Add one (checkout -> email) so the
     architecture shows it.
\`\`\`

- Any connection that joins the two components carries it, in either direction and with
  any arrow: a reply travels back along the connection that carried the call.
- A component stands for its parts. A connection to or from an ancestor or a nested part
  of either component counts, so \`storefront -> checkout\` carries a hand-off from
  \`storefront\` to \`checkout.api\`.
- These are not hand-offs: two nodes done by the same component, or by a component and
  one nested in it; an arrow with an end that has no \`in\`; a tie (\`--\`).
- An arrow into an \`end\` is not checked. An end is an outcome, not something its
  component is asked to do.

The usual fix is to add the connection: the flow has found something the architecture
left out. Otherwise the node names the wrong component.

#### Playing a flow

A flow can be played. It begins at its \`start\` (without one, at a node nothing leads to)
and follows \`->\`, \`-->\` and \`~>\` from node to node. Where several arrows lead on, at a
decision or a fork, the reader picks one. Ties are never followed and notes are never
visited.

The editor plays a flow on the flow itself, and can show the same walk on the
architecture canvas: the component doing the current step is lit, and so is the
connection that carried the last hand-off. This is why hand-offs travel on connections.

#### How a flow is drawn

- Each node is a card with its name and the component that does it, carrying that
  component's icon and color. Who does what is visible on every card, so a flow needs no
  lanes. An \`icon\` or \`color\` in the node's body replaces the component's.
- A flow is arranged automatically and reads top to bottom from its start. The first
  arrow written out of a node carries straight on below it; its other arrows branch off
  to the right. So write the arrow of the main path first, and the alternatives after
  it. Each group is drawn as a titled region around its nodes, and a note sits beside
  the node it is tied to. A node someone dragged keeps its place in the \`layout\` block
  (§7).
- Canonical form keeps flows in document order. In each, the nodes come first in the
  order written (a group where its first node is, with its nodes inside), then a blank
  line, then the arrows in the order written. Nothing in a flow is sorted.

#### Flows and the rest of the document

- Renaming or moving a component updates every node that is \`in\` it. Removing one leaves
  its nodes in the flow, done by no component.
- \`flow\`, \`group\`, \`start\`, \`step\`, \`decision\`, \`state\`, \`end\` and \`note\` are keywords
  only where a view or a node can start, so they stay usable as component and node ids.
- There are no \`sequence\` or \`states\` blocks: both are flows, and a file that has one
  doesn't parse (\`E001\`).

### 6.2 Data models

An **entities** block is a data model: the entities a store holds, their fields, and how
they refer to each other.

\`\`\`\`
entities schema "Links schema" on db {
  entity link "Link" {
    id uuid pk
    slug text unique
    url "varchar(2048)"
    expires_at timestamp optional
  }
  entity click "Click" {
    id uuid pk
    link_id uuid -> link.id
    at timestamp
  }
}
\`\`\`\`

- \`entities <id> ["Name"] [on <path>] { <entities> }\`. \`on\` names the store it models
  (\`E101\` when it isn't a component).
- \`entity <id> ["Name"] [{ <fields> }]\`, entity ids unique in the model (\`E002\`).
- A field is one line: \`<name> <type> [pk] [unique] [optional] [-> <entity>[.<field>]]\`.
  The type is an identifier or, for anything else, a quoted string (\`"varchar(2048)"\`);
  types aren't checked. \`-> link\` refers to another entity of the same model, \`-> link.id\`
  to one of its fields (\`E102\` when either doesn't exist). Field names are unique per
  entity (\`E002\`).
- A model may describe the same tables as a component's \`schema\` payload; the payload is
  free-form detail, the model is what the diagram draws.

### 6.3 Views in general

Flows and data models are **views**: diagrams over the same document. They share one id
namespace (\`E002\`), so a view's id alone names it. Their diagrams are arranged
automatically; nodes someone placed by hand keep their place in the \`layout\` block (§7).
Canonical form writes the flows first, then the data models, each kind in document order
with its contents as written. Renaming or moving a component on the canvas updates the
views that name it; removing it leaves a flow's nodes done by no component and clears a
model's \`on\`. A three-way merge takes each view whole, by id.

## 7. The \`layout\` block

Everything presentational, in one machine-managed section at the end of the file:

\`\`\`
layout {
  web: { at: [0, 4], size: [4, 3] }
  backend: { at: [6, 0], size: [12, 6] }
  api: { at: [1, 2], size: [4, 3] }
  api.checkout: { at: [0, 0], size: [4, 3] }
  db: { at: [7, 2], size: [4, 3] }
}
\`\`\`

- Keys are the paths of components and planes. Values: \`at\` (grid cell, \`[col, row]\`)
  and \`size\` (grid cells).
- Every canvas has its own grid: the top level, and the inside of each component
  (\`api.checkout\` above is placed inside API, not beside it). \`at\` is relative to its
  canvas, or to the plane the item sits on — moving a plane moves what's on it.
- Grid-based: all positions are integer grid cells, matching the app's snap-to-grid
  canvas (React Flow).
- **Machine-managed.** The canvas writes it; agents only when asked to arrange the
  diagram. A component or plane with no layout entry — e.g. in a file an agent wrote or
  that was pasted in — is positioned by the auto-layout engine on load, and its
  computed position is then written back. A plane grows to hold what's on it.
- Layout is always optional, never load-bearing: deleting the entire block yields the
  same architecture, auto-laid-out.
- Views are laid out automatically, but a node of a flow or an entity of a data model
  that someone dragged keeps its place, in a group per view:

  \`\`\`
  layout {
    api: { at: [6, 2], size: [4, 3] }
    view place_order {
      receipt: { at: [52, 14] }
    }
  }
  \`\`\`

  \`at\` is the node's top-left corner, \`[column, row]\`, in the view's own grid of 20px
  cells (half a canvas cell). A flow's groups have no entry: a group is drawn around its
  nodes, wherever they are. An entry for a node that isn't there is \`W303\` and is
  dropped. Agents leave these out, like the rest of the block.
- Agent guidance (stated in docs and in the export header): read \`layout\` as the
  author's arrangement — context for how they see the system, never something to
  implement; leave it out when writing (surviving components keep their positions,
  new ones are auto-placed) unless asked to arrange the diagram.

## 8. Validation

A document is **valid** when:

| code   | rule                                                             | severity |
| ------ | ---------------------------------------------------------------- | -------- |
| \`E001\` | file parses (header, declarations, fences)                       | error    |
| \`E002\` | ids unique within their scope, components and planes together; view ids unique across all views; a flow's node and group ids, a model's entity ids and an entity's field names unique | error    |
| \`E003\` | payload names unique per component / per connection              | error    |
| \`E004\` | at most one \`shape\`, one \`icon\` and one \`color\` per component; one \`icon\` and one \`color\` per flow node | error    |
| \`E101\` | every connection endpoint, flow node's \`in\` and data model's \`on\` resolves to a declared component | error    |
| \`E102\` | a flow's arrows join nodes of that flow; entity references resolve inside their model | error    |
| \`E201\` | \`json\` / \`yaml\` / \`table\` payloads parse in their format         | error    |
| \`E401\` | a file named by \`use\` / \`import\` exists (§2.2)                   | error    |
| \`E402\` | files don't use each other in a loop                             | error    |
| \`E403\` | a file is used by one component only                             | error    |
| \`E404\` | a component that uses a file declares nothing inside itself in the file that says so | error    |
| \`E405\` | a used file's path is relative and stays inside the root's folder | error    |
| \`W301\` | type tag resolves in the catalog                                 | warning  |
| \`W302\` | duplicate connection                                             | warning  |
| \`W303\` | layout entry references a declared component or plane, or a node of the view it names | warning (entry dropped) |
| \`W304\` | shape is one the language knows (§3.3)                           | warning (drawn as a box) |
| \`W305\` | icon is one the tools know (§3.3), on a component or a flow node | warning (no icon drawn) |
| \`W306\` | color is a palette name or \`#rrggbb\` (§3.3), on a component or a flow node | warning (type's color drawn) |
| \`W307\` | every hand-off in a flow travels on a connection (§6.1)          | warning  |
| \`W309\` | every \`src\` path exists in the repository (§3.3)                 | warning (code check only) |
| \`W310\` | code that imports another component's code has a connection to it | warning (code check only) |

Errors block agent export ("copy as prompt") and mark the document invalid in the UI;
the canvas still renders as much as it can. Warnings never block anything.

\`W309\` and \`W310\` need the code, so only \`archer check --code\` reports them; validation
of the document alone never does. Each file belongs to the component whose \`src\` covers it
most closely (a folder covers everything under it). An import between two components'
files needs a connection between them, their ancestors or their parts, in either direction
and with any arrow; an import between a component and a part nested in it needs none.

The canvas enforces \`E101\` interactively: an arrow dropped on empty canvas snaps back —
a dangling connection is never created in the first place.

## 9. Compilation targets

1. **Canonical form** — the formatter output the app always saves: fixed section order,
   sorted connections, normalized whitespace. Ensures clean diffs.
2. **Agent export ("copy as prompt")** — canonical form with a complete \`layout\` block
   (every component placed, as the canvas draws it), prefixed by a short fixed header
   telling the agent what Archer is, how to read it (layout included), and that this
   document is the implementation spec. One click, ends up on the clipboard.
3. **Image export** — PNG of the current canvas view, for pasting alongside the code.

## 10. Full example

\`\`\`\`
arch "Acme SaaS" v0.2

component web "Next.js App" @vercel.nextjs {
  shape browser
  desc "App shell + marketing. RSC, deployed on Vercel."
  src "apps/web"
  src "packages/ui"
}

plane backend "Backend" @vercel {
  desc "Everything server-side lives on Vercel."
  component api "API" @vercel.functions {
    desc "Route handlers. Auth via session cookie."
    endpoints table \`\`\`
    | method | path            | purpose            |
    | ------ | --------------- | ------------------ |
    | POST   | /api/checkout   | create session     |
    | GET    | /api/projects   | list projects      |
    \`\`\`
    component checkout "Checkout" {
      icon shopping_cart
      desc "Creates Stripe checkout sessions."
    }
    component projects "Projects" {
      icon folders
    }
  }
  component db "Postgres" @supabase.postgres {
    shape cylinder
    desc "Primary datastore."
    schema json \`\`\`
    {
      "users":    { "id": "uuid pk", "email": "text unique" },
      "projects": { "id": "uuid pk", "owner_id": "uuid fk users.id" }
    }
    \`\`\`
  }
}

component auth "Auth Service" {
  icon lock_key
  desc "Our own thin wrapper over Cognito — issues sessions."
}

component cognito "Cognito" @aws.cognito {
  shape cloud
}

component stripe "Stripe" @stripe {
  shape cloud
}

api -> db @sql

api.checkout -> stripe @http : "checkout sessions" {
  request json \`\`\`
  {
    "price_id": "string",
    "success_url": "url",
    "cancel_url": "url"
  }
  \`\`\`
}

api.projects -> db @sql
auth -> cognito @http
web -> api @http
web -> auth @http : "login"

flow upgrade "Upgrade to a paid plan" {
  start click "Clicks Upgrade" in web
  step session "Create a checkout session" in api.checkout
  step pay "Take the payment" in stripe {
    desc "Stripe's hosted checkout page."
  }
  decision paid "Paid?" in api.checkout
  step record "Record the plan" in db
  end upgraded "On the paid plan" in web {
    color green
  }
  end unchanged "Still on the free plan" in web

  click -> session @http : "POST /api/checkout"
  session -> pay @http : "price, success and cancel URLs"
  pay --> paid : "session status"
  paid -> record @sql : "yes"
  record --> upgraded
  paid --> unchanged : "no"
}

layout {
  api: { at: [1, 2], size: [4, 3] }
  api.checkout: { at: [0, 0], size: [4, 3] }
  api.projects: { at: [0, 5], size: [4, 3] }
  auth: { at: [0, 8], size: [4, 3] }
  backend: { at: [6, 0], size: [12, 6] }
  cognito: { at: [0, 13], size: [4, 3] }
  db: { at: [7, 2], size: [4, 3] }
  stripe: { at: [20, 3], size: [4, 3] }
  web: { at: [0, 3], size: [4, 3] }
}
\`\`\`\`

## 11. Grammar sketch (EBNF-ish)

\`\`\`
file        = header { declaration | connection | view } [ layout ] ;
view        = flow | entities ;
header      = "arch" string version ;
declaration = component | import | plane ;
component   = "component" id [ string ] [ type ] [ "{" { bodyitem } "}" ] ;
import      = "import" string "as" id [ string ] [ type ] [ "{" { bodyitem } "}" ] ;
bodyitem    = shape | icon | color | desc | src | use | declaration | payload ;
use         = "use" string ;
plane       = "plane" id [ string ] [ type ] [ "{" { planeitem } "}" ] ;
planeitem   = desc | declaration ;
shape       = "shape" id ;
icon        = "icon" id ;
color       = "color" ( id | string ) ;
desc        = "desc" ( string | tripleString ) ;
src         = "src" string ;
payload     = id format fence ;
format      = "json" | "yaml" | "table" | "markdown" ;
connection  = path arrow path [ type ] [ ":" string ] [ "{" { payload } "}" ] ;
arrow       = "->" | "<->" | "--" ;
flow        = "flow" id [ string ] "{" { flownode | group | flowedge } "}" ;
flownode    = nodekind id [ string ] [ "in" path ] [ "{" { icon | color | desc } "}" ] ;
nodekind    = "start" | "step" | "decision" | "state" | "end" | "note" ;
group       = "group" id [ string ] "{" { flownode } "}" ;
flowedge    = id flowarrow id [ type ] [ ":" string ] ;
flowarrow   = "->" | "-->" | "~>" | "--" ;
entities    = "entities" id [ string ] [ "on" path ] "{" { entity } "}" ;
entity      = "entity" id [ string ] [ "{" { field } "}" ] ;
field       = id ( id | string ) { "pk" | "unique" | "optional" } [ "->" id [ "." id ] ] ;
type        = "@" id { "." id } ;
path        = id { "." id } ;
layout      = "layout" "{" { path ":" layoutval | "view" id "{" { id ":" layoutval } "}" } "}" ;
\`\`\`

## 12. Open questions (deferred)

- In-file custom type definitions for portability.
- Per-technology payload validation (\`sql\`, \`openapi\`, \`terraform\` formats).
- Named layouts over one model (C4-style level switching).
`;
