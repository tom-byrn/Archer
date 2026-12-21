import { LANGUAGE_SPEC } from "./languageSpec";

export const BRIEF = `Archer is an architecture-design tool: a drag-and-drop canvas for humans and a strict text language (".arch" documents) for agents, compiling losslessly into each other. Through this MCP server you can do everything a human can do in the app: create/read/update/delete projects, design systems (components nested to any depth, planes that group them, connections, validated schema payloads), define custom component types, and control presentation.`;

export const GUIDE = `# Archer MCP Server — Agent Guide

${BRIEF}

## The mental model (read this first)

1. **A project IS one Archer text document.** There is no separate diagram
   state: the canvas humans see is rendered from the exact source you read and
   write. Editing the source edits their canvas, live.
2. **Everything semantic is in the source; everything visual is in the
   \`layout\` block** at the end of the document. You normally never write
   \`layout\` — the server auto-completes it and preserves the human's manual
   arrangement when you update (see "Layout rules" below). What you do write
   for readers is a component's \`shape\` and the planes that group
   components (see "Shapes" and "Group with planes" below).
3. **The language is strict.** Writes are rejected while the document has
   errors (unresolved connection endpoints, invalid payloads, duplicate ids).
   The workflow is: write → get diagnostics → fix → retry. Diagnostics carry
   codes and line numbers; fix exactly what they name.

## Keep every canvas readable (the most important habit)

A canvas showing 30 boxes and 50 crossing lines tells nobody anything, however
accurate it is. Archer's answer is nesting: any component can hold
components, to any depth, and the human opens a box to see inside it. Design
a big system as a stack of small canvases, not one big one.

- **Budget: about 5–9 components per canvas, 12 at most, and about as many
  lines as components.** The budget applies to the top level and again to
  the inside of every component. Depth is free; width is what makes a
  diagram unreadable.
- **Design top-down, like zooming in.**
  1. The top level is the whole system in one picture: who uses it, the
     product's few main parts, where data lives, and the outside world.
     Someone new should get the story in ten seconds.
  2. Inside each main part: its services, apps or modules.
  3. Inside those: their parts (handlers, workers, tables, …), as far down as
     is useful. A large codebase usually needs three or four levels.
- **Don't mirror the repository's folder list.** Twenty packages are not
  twenty top-level boxes: group them by what they do for the system, and
  put each package (with its \`src\`) inside the group it belongs to.
- **Over budget? Nest.** Find the components that work together for one
  purpose (the packages behind the API, a job system's workers, the stores
  of one service) and move them inside one component named for that
  purpose. Their connections to the rest now show as a line to that box.
- **Planes don't reduce clutter.** Everything on a plane is still drawn on
  the same canvas. A plane with more than three or four components is
  usually a component waiting to be nested: write
  \`component core "Core" { … }\` instead of \`plane core "Core" { … }\`,
  and connect to \`core\`.
- **Group the outside world.** Email, OAuth, KMS, captcha and webhook
  providers become one \`component external "External Services"\` (shape
  \`cloud\`) with each provider nested in it. Keep a provider at the top
  level only when it is central to the story (the payment provider of a
  shop).
- **Every connection costs a line on each canvas above it.** A connection to
  a nested part is drawn, one level up, as a line to the box that holds it
  (several between the same two boxes share one line). Draw the flows that
  matter; connect to the whole component (\`web -> core\`) when which part
  receives it isn't the point; and connect clients to the entry point, not
  to every service behind it.

A codebase with apps, a dozen packages, three stores and eight providers
still reads at a glance as five boxes and four lines:

    arch "Signing Platform" v0.2

    component signer "Signer" {
      shape person
      color sky
    }

    component web "Web App" @vercel.nextjs {
      shape browser
      color sky
      src "apps/web"
    }

    component core "Core" {
      color blue
      desc "Business logic every app shares: documents, signing, auth."
      src "packages/lib"
      component documents "Documents" {
        color blue
        desc "Envelopes, recipients and fields."
      }
      component signing "PDF Signing" {
        color blue
        src "packages/signing"
      }
      component auth "Auth" {
        shape lock
        color rose
        src "packages/auth"
      }
    }

    component data "Data" {
      icon database
      color teal
      component db "Postgres" @postgres {
        shape cylinder
      }
      component files "Object Storage" @aws.s3
    }

    component external "External Services" {
      shape cloud
      component kms "Google Cloud KMS" @gcp
      component email "Email Provider"
      component oauth "OAuth Providers"
    }

    core -> data.db @sql
    core.auth -> external.oauth @http
    core.documents -> data.files @http : "PDFs"
    core.documents -> external.email @http : "invites"
    core.signing -> external.kms @http : "sign digest"
    signer -> web @http
    web -> core @http

Each of those boxes then gets the same treatment inside (\`core.documents\`
can hold its own parts, and so on). The \`nesting\` and \`music-streaming\`
worked examples (\`get_example\`) show more: the second is a whole product
whose top level is nine boxes.

\`create_project\`, \`update_project\` and \`validate_source\` return
\`hints\` when a canvas is over budget, naming it. When you are designing the
document, act on them before you finish. When you are making a small edit to
a document the user arranged, mention them instead of restructuring it unasked.

## Authentication

The user connected this server and approved it in their browser (MCP OAuth,
signing in to Archer with GitHub), so you already act as them — there is
nothing to configure and no key or token to ask for. A user can belong to
several workspaces (Personal plus team workspaces, each with a role).
Project tools operate on the CURRENT workspace, Personal by default:
\`list_workspaces\` shows them, \`use_workspace\` switches (remembered across
sessions). Viewers can read but writes are refused. If a project tool
fails, call \`get_workspace_info\` and relay what it reports.

## Standard workflows

### Read an existing architecture
1. \`list_projects\` → pick the project id.
2. \`get_project\` → the full source plus current diagnostics.
3. To hand the architecture to another model or use it as an implementation
   spec: \`compile_for_agent\` (keeps the layout for context, prepends a reading guide).

### Modify an existing architecture
1. **Always \`get_project\` first** and base your edit on the returned source —
   \`update_project\` replaces the whole document, so editing blind discards
   the human's other changes.
2. Send the full modified source to \`update_project\`.
3. If the result reports errors, the write was REJECTED — nothing was saved.
   Fix the diagnostics and resend. Warnings do not block.

### Work on part of a large document
You don't need the whole source to change one piece of it.
1. \`get_outline\` → one line per component with its full dot-path (and the
   views), small enough to read whole.
2. \`get_part\` with \`path\` (a component) or \`view\` (a view id) → just that
   piece: the component with everything nested in it and every connection
   with an end in it (full paths from the root), or the one view, plus a
   \`version\`.
3. Edit that text and send it to \`update_part\` with the \`version\`. It
   replaces the component and the connections touching it (or the view) and
   leaves everything else as it is. A new path adds a component, an empty
   source deletes it. The whole document is still validated, and a stale
   \`version\` is refused: read the part again.
For a change that spans many components, use \`get_project\`/\`update_project\`.

### Create a new architecture
1. Optionally \`list_types\` to use component types that render with real icons:
   vendor-neutral building blocks for system designs (\`@load_balancer\`,
   \`@api_gateway\`, \`@rate_limiter\`, \`@cdn\`, \`@cache\`, \`@queue\`,
   \`@database\`, \`@object_storage\`, …) and real technologies for concrete
   stacks (\`@postgres\`, \`@aws.sqs\`, \`@kafka\`, …).
2. Plan the top level first: the five to nine boxes that tell the story,
   then what goes inside each (see "Keep every canvas readable"). Give
   components colors by role as you write them (see "Colors").
3. Write a \`flow\` for each scenario that matters (the main request, the
   sign-up, the job that runs at night): it is what the user plays to see
   the system work (see "Write what happens as flows").
4. \`create_project\` with your source. Same validation gates as update.
   If the result has \`hints\` (a crowded canvas, or a mostly grey
   diagram), fix them with \`update_project\`.
5. The result includes an editor URL — share it with the user.

### Use a worked example
1. \`list_examples\` — the worked examples from the docs, each with the
   language features it shows and links for the user (its docs section, and
   a sandbox that opens it in the editor without an account).
2. \`get_example\` — one example's full, canonical source: a model to follow
   when writing, or pass it to \`create_project\` to give the user an
   editable copy.

### Add a technology/service that has no type in the catalog
1. \`list_types\` with a search term to confirm it's missing.
2. Either use an untyped component (fine; give it an \`icon\` that says what
   it is), or \`create_custom_type\` (name, glyph — any icon name — and
   color) → it returns a \`@custom.*\` tag
   usable immediately in any project of this workspace and visible in the
   human's palette.

### Review what changed
1. \`get_history\` lists revisions newest-first with who saved (the human, or an
   agent by its client name), when, their one-line summary, and counts of
   components, planes and connections added, removed and changed (a
   connection counts as changed when only its payloads differ).
2. \`diff_project\` returns the structured diff — by default the latest change
   (current document vs. the revision before it); pass revision ids for any
   two points. \`get_revision\` fetches a past source; to roll back, send it to
   \`update_project\`.
3. Humans see the same feed in the app, and every write you make is
   attributed to your client name — so **always pass a \`summary\`** to
   \`create_project\`/\`update_project\` saying what you changed and why.

### Projects stored in a repository file
A project can be stored in a \`.arch\` file in a GitHub repository instead of
in Archer (\`get_project\` then returns \`repository.path\`). That file, on
that branch, is the source of truth:
- **Working in that repository? Edit the file, not the project.** Change it
  in the same commit or pull request as the code it describes and validate
  it with \`archer check\` (no sign-in needed). When your change reaches the
  branch, the canvas follows on its own.
- Write only architecture to the file: canonical form, **no layout block**
  (canvas positions stay in Archer). \`format_source\` gives canonical form.
- \`update_project\` on such a project saves to its **unpublished draft**; a
  human publishes drafts back to the repository as a pull request. Use it
  only when you have no checkout of the repository.
- A document can be **spread over several files** (spec §2.2): a component
  whose body says \`use "./services/billing/billing.arch"\`, or
  \`import "./services/billing/billing.arch" as billing\`, keeps its inside
  in that file. Edit the file that holds what you're changing: the parts of
  billing and the connections between them in \`billing.arch\` (paths there
  are relative to billing: \`checkout -> ledger\`); a connection that leaves
  billing in the file above, with full paths (\`billing.ledger -> db\`).
  Paths never change. When one file grows past a few screens, give a part
  its own file next to its code. \`archer check architecture.arch\` checks
  every file it reaches.
- Over MCP the files are put together: \`get_project\` and \`get_part\`
  show a component that uses a file with its \`use\` (or as
  \`import "…" as billing "Billing" { … }\`) and its contents inline. Keep
  the \`use\`/\`import\` line when you edit; publishing writes each piece
  back to its file.

### Link components to code
- The \`src "…"\` field inside a component body records where it lives:
  a repo-relative path to a file or a folder (\`src "apps/api/src/billing"\`)
  or a URL. A component that spans several places gets one \`src\` line for
  each. Set it whenever you know the location — humans jump to it from the
  canvas, and drift checks start there. Keep it up to date when you move code.
- Keep \`src\` to where the component is **implemented**, not everything it
  uses. A page that renders a shared table component, imports a UI kit or
  calls a utility module does not cite those files: they are dependencies,
  not the component (if one matters architecturally, it is its own component
  with its own \`src\`, connected or nested). Prefer the component's folder
  over a list of the files in it. One to a few \`src\` lines is normal; a
  long list means you are cataloguing imports.

### Drift check (does the code still match the architecture?)
0. If \`get_project\` returns a \`repository\`, that repo at that branch is
   the codebase to check. If it returns null and the user names the repo,
   call \`link_repository\` first so the human sees commits next to
   architecture changes and \`src\` links resolve.
1. If you can run the Archer CLI in the repository, run
   \`archer check <file> --code\` first. It reads the JS/TS imports and reports
   what a static check can see: \`src\` paths that don't exist (\`W309\`), and
   code that imports another component's code with no connection between
   them (\`W310\`). Take those as found; don't check them again by hand. Its
   hint lists connections that no import backs: those are often calls over
   the network, so judge each one.
2. \`get_project\` — read every component, its \`desc\`, payloads and \`src\`.
3. For each component, find the implementation: follow \`src\`, else search
   the repo. Judge what a static check can't see: whether the code does what
   the \`desc\` and payloads say (schemas, endpoints, env vars), calls over
   the network, code in other languages, and code that no \`src\` covers.
4. \`report_drift\` with ONE finding per discrepancy: \`missing\` (declared,
   no implementation found), \`changed\` (implementation differs — say how in
   \`note\`), \`extra\` (in the code, not in the document — suggest a \`name\`
   and the \`src\` where you found it). Include the CLI's findings: a
   \`W309\` is \`missing\` on its component, a \`W310\` is \`changed\` on the
   importing one, with the message as the note. A report replaces the last
   one, so send everything in one call. \`archer check <file> --code --report\`
   sends the CLI's findings alone: use it only when you found nothing more.
   Send an EMPTY list when everything matches so the human sees a green
   state.
5. Never modify the document during a drift check unless the user asked;
   they act on the findings from the canvas (badges + an "add to document"
   action for extras).

## Writing good Archer documents (agent-specific advice)

The full language specification is at the end of this guide. Key habits:

- **Ids** are snake_case and unique per scope; display names go in quotes:
  \`component api_gw "API Gateway" @aws.api_gateway\`.
- **Reference by dot-path** from the root: \`orders.api -> orders.db @sql\`.
  Planes are not part of paths.
- **Never point a connection at an undeclared component** — that is error
  E101 and blocks the write. Declare every endpoint.
- **Put real detail in payloads.** A Postgres component should carry its
  schema; an API should list its endpoints. \`json\`/\`yaml\`/\`table\` payloads
  are syntax-validated (E201 blocks the write); \`markdown\` is free-form:

      component db "Postgres" @postgres {
        desc "Primary datastore."
        schema table \`\`\`
        | column | type | notes |
        | ------ | ---- | ----- |
        | id     | uuid | pk    |
        \`\`\`
      }

- **Put contracts on connections.** A connection takes the same payload
  blocks in a \`{ … }\` body: the message schema on a \`@queue\` edge, the
  request/response shape on an \`@http\` call, the event names on an
  \`@event\` bus. That is where the next agent looks for the interface:

      orders.api -> order_events @queue : "order placed" {
        message json \`\`\`
        { "order_id": "uuid", "total_cents": "int" }
        \`\`\`
      }

- **Write what happens as flows.** Connections say who talks to whom; a
  \`flow\` says what happens, step by step, for one scenario: a sign-up, a
  checkout, a cache miss, the life of an order. It is the one view for
  behavior, and often the first thing a human opens: every node is a card
  with the icon and color of the component that does it, and the flow
  plays one step at a time, on its own diagram or on the architecture
  canvas. Agents read it as a test scenario:

      flow checkout "Check out" {
        start pay "Shopper clicks Pay" in web
        step create "Create the order" in orders.api
        step insert "Save the order" in orders.db
        decision saved "Saved?" in orders.api
        step accept "Accept the order" in orders.api
        step announce "Publish order placed" in order_events
        end placed "Order placed" in web {
          color green
        }
        end failed "Order failed" in web {
          color red
        }

        pay -> create @http : "POST /orders"
        create -> insert @sql : "INSERT order"
        insert --> saved : "row or error"
        saved -> accept : "yes"
        accept ~> announce @queue : "order placed"
        accept --> placed : "201 Created"
        saved --> failed : "no"
      }

  - **Nodes first, then arrows.** A node is
    \`<kind> <id> "Name" in <component path>\`. The kinds: \`start\` (what
    sets it off), \`step\` (something a component does), \`decision\` (a
    question; the labels of the arrows out of it are the answers),
    \`state\` (a status something rests in until an event moves it on),
    \`end\` (an outcome; a flow can have several) and \`note\` (a remark,
    tied to a node with \`--\`).
  - **Arrows join node ids, never component paths** (E102). \`a -> b\` is
    "then", and a call when the two nodes are done by different
    components; \`b --> a\` is the reply; \`a ~> b\` is handed off without
    waiting (an event, a queued job); \`a -- b\` ties a note to a node and
    is never followed. Each takes an optional \`@type\` and \`: "label"\`.
  - **Say who does it.** \`in\` names the most specific component that does
    the step (\`in orders.api\`, not \`in orders\`). Leave it off only for
    something no component does.
  - **A reply goes to the node where the caller carries on**: a new step,
    decision or end, not back to the node that made the call. A loop is an
    arrow back to an earlier node, labelled with why ("retry").
  - **Hand-offs travel on connections.** An arrow between nodes done by
    two different components needs a connection joining them, in either
    direction (W307 warns otherwise). Add the connection rather than
    dropping the step: the flow found something the architecture left out.
  - **The life of a thing is a flow too.** Write each status as a
    \`state\` \`in\` the store that holds it, a \`start\` for what creates it,
    \`end\`s for where it stops, and label each arrow with the event:

        flow order_status "Order status" {
          start created "Order created" in orders.api
          state placed "Placed" in orders.db
          state paid "Paid" in orders.db
          end shipped "Shipped" in orders.db

          created -> placed @sql : "INSERT order"
          placed -> paid : "payment captured"
          paid -> shipped : "label printed"
        }

  - **Write the main path's arrow first.** A flow is drawn top to bottom:
    the first arrow out of a node carries straight on below it and the
    others branch off to the right. Out of a decision, write the arrow
    for the way things usually go first, then the exceptions.
  - **Frame a phase with a group**: \`group payment "Payment" { … }\` around
    the nodes of one phase, transaction or retry loop. One level only, and
    arrows are written after the nodes, never inside a group.
  - **Name nodes the way a person would say them** ("Charge the card",
    "Paid?", "Awaiting the bank"), not after functions. A node's body takes
    \`desc\`, \`icon\` and \`color\`; use them sparingly: \`color red\` on the
    end where it failed, \`color green\` where it worked.
  - One scenario per flow, about 20 nodes at most. What you would draw
    elsewhere as a sequence diagram, an activity diagram or a state machine
    is a flow here; \`sequence\` and \`states\` blocks don't parse.
- **Data models, when a store's tables matter.** An \`entities\` block is a
  store's data model, one field per line:

      entities orders_schema "Orders" on orders.db {
        entity order {
          id uuid pk
          customer_id uuid -> customer.id
          total_cents int
        }
        entity customer {
          id uuid pk
          email text unique
        }
      }

  Flows and data models are views: they share one id namespace, name
  components by path, and are arranged for you (leave them out of
  \`layout\`).
- **Use \`desc\` on every non-obvious component** — it is what humans read in
  the detail panel and what agents rely on when implementing.
- **Add \`src\` when you know where a component lives in code** — it is how
  the next agent (or you, later) finds the implementation. Cite the
  component's own folder or entry points, never the shared components,
  libraries and helpers it imports.
- **Nest the parts inside the thing they belong to**: a service's API and
  database, a cluster's services, an agent's tools. Any component can hold
  components, at any depth. The human sees it as one box and opens it to
  see its parts, so nesting is how a big system stays readable (see "Keep
  every canvas readable" for the budget). Connect
  across any depth, to a part (\`web -> orders.api\`) or to the whole
  component (\`web -> orders\`), whichever is true.
- **Group with planes, not wrapper components.** A \`plane\` is a titled
  region of the canvas (a frontend and a backend, a cloud account, a VPC)
  and nothing more: the components declared in its body sit on it and keep
  their paths (\`api\`, not \`backend.api\`), and a connection can never
  name a plane (E101). Planes nest, take a \`@type\` and a \`desc\`, and can
  go inside a component too:

      plane frontend "Frontend" {
        component web "Web App" @vercel.nextjs
      }

      plane backend "Backend" @aws {
        component api "API" @aws.api_gateway
        component db "Postgres" @aws.rds
      }

      api -> db @sql
      web -> api @http

  Use a plane when the group is only where things are; nest when the parts
  make up one thing that others talk to.
- **Type tags are optional.** An unknown tag is only a warning (renders as a
  generic box); prefer catalog/custom tags when a good one exists.
- **Shapes.** A component is drawn as a box unless its body says otherwise
  with \`shape <name>\`: \`cylinder\` for a database, \`memory\` for a
  cache, \`queue\` for a queue or stream, \`cloud\` for an outside service,
  \`globe\` for the internet, \`person\` and \`people\` for users and teams,
  \`robot\` for an AI agent, \`brain\` for a model, \`gear\` for a worker,
  \`clock\` for a scheduler, \`lock\` for auth, \`browser\`, \`phone\` and
  \`terminal\` for clients, flowchart shapes (\`pill\`, \`diamond\`,
  \`parallelogram\`) and many more (spec §3.3, or \`list_types\`). The type
  still picks the icon and color inside the shape. Shapes make a diagram
  readable at a glance: use them where they say something, and leave the rest
  as boxes:

      component orders "Orders" @postgres {
        shape cylinder
        desc "Every order and its line items."
      }
- **Icons.** A component shows its type's icon, and an untyped one shows
  none, unless its body names one with \`icon <name>\`: a Phosphor icon in
  snake case (\`icon shopping_cart\`, \`icon credit_card\`,
  \`icon user_circle\`) or a catalog icon (\`database\`, \`server\`,
  \`queue\`; Phosphor's own name works for those too, \`hard_drives\` for
  \`server\`). \`list_types\` lists every icon by group. Give an untyped
  component an icon when one says what it is; a typed one rarely needs one.
- **Colors — color every document you write.** A component is drawn in its
  type's color unless its body names one with \`color <name>\` (\`red\`,
  \`orange\`, \`amber\`, \`yellow\`, \`lime\`, \`green\`, \`emerald\`,
  \`teal\`, \`cyan\`, \`sky\`, \`blue\`, \`indigo\`, \`violet\`,
  \`purple\`, \`fuchsia\`, \`pink\`, \`rose\`, \`slate\`) or
  \`color "#rrggbb"\`. Untyped components and the vendor-neutral types
  (\`@service\`, \`@queue\`, \`@worker\`, \`@database\`, …) are slate grey,
  so a document without colors is a wall of grey that hides its structure.
  A color draws the component's icon in it and tints its card or shape; a
  product's logo keeps its own colors, so on a vendor type it only tints the
  card. Rough guidelines:
  - **Color by meaning, with 3–6 colors per document**, and keep the same
    scheme on every canvas. By role (below) suits most systems; by domain
    or team suits a story about ownership (each domain one color, its parts
    too).
  - **Role colors**, when nothing better suggests itself:

    | Role | Color |
    | ---- | ----- |
    | People, clients and apps | \`sky\` |
    | Edge: gateways, CDNs, load balancers | \`indigo\` |
    | Services and business logic | \`blue\` |
    | Data: databases, caches, storage | \`teal\` |
    | Messaging: queues, streams, events | \`amber\` |
    | Jobs, workers and schedulers | \`orange\` |
    | AI: models, agents, RAG | \`violet\` |
    | Auth and security | \`rose\` |
    | Outside services | none, or \`slate\`: let them stay quiet |

  - **Same role, same color.** Don't give every component its own color; a
    rainbow says nothing. A component with parts takes its group's color,
    and its parts follow the scheme on their own canvas.
  - **One accent to make a point** is fine: the new parts of a proposal, or
    where the money flows (the \`music-streaming\` example makes it
    \`emerald\`). Say what it means in a \`desc\` or your summary.
  - **Keep red for trouble**: something deprecated, failing or about to go.
  - **In the user's document, keep their colors.** Color what you add to
    match their scheme, and don't recolor what they chose unless asked.
- **AI systems have their own building blocks:** \`@llm\`, \`@agent\`, \`@mcp\`
  (an MCP server), \`@tool\`, \`@rag\`, \`@embeddings\`, \`@vector_db\`,
  \`@memory\`, \`@guardrails\`, \`@evals\` and more (\`list_types\` with search
  \`ai\`), beside the vendors (\`@anthropic\`, \`@openai\`, \`@pinecone\`, …).
  Draw an agent's calls to MCP servers as \`@mcp\` connections, and one agent
  calling another as \`@a2a\`.
- Match the user's requested granularity: one \`@postgres\` node with a schema
  payload, or individual \`@postgres.table\` children — both are idiomatic.

## Layout rules (presentation)

- The machine-managed \`layout\` block holds grid positions and sizes of
  components and planes. The top level and every component's inside each
  have their own grid.
- **Omit layout entirely when writing.** On save, the server keeps the
  existing positions of every component that still exists and auto-places
  only new ones. Humans' hand-arranged canvases survive your edits.
- You MAY include a layout block if you have an explicit reason (e.g. the user
  asks you to arrange the diagram); entries are \`path: { at: [col, row],
  size: [w, h] }\` on an integer grid, with \`at\` relative to the item's
  canvas, or to the plane it sits on.
- To re-arrange everything from scratch, \`auto_layout_project\` with
  \`reset: true\`.

## Error reference (what blocks a write)

| Code | Meaning | Fix |
| ---- | ------- | --- |
| E001 | Syntax error, including a \`sequence\` or \`states\` block (write a \`flow\`) | Follow the message; check fences and quotes |
| E002 | Duplicate id in one scope (components and planes share ids), two views with one id, or a duplicate inside a view (a flow's nodes and groups share ids) | Rename one of them |
| E003 | Duplicate payload name on one component or connection | Rename one payload |
| E004 | More than one \`shape\`, \`icon\` or \`color\` on a component, or \`icon\` or \`color\` on a flow node | Keep one |
| E101 | A connection endpoint, the component after a flow node's \`in\` or a data model's \`on\` doesn't resolve, or is a plane | Declare the component, fix the path, or use a component on the plane |
| E102 | An arrow in a flow has an end that isn't a node of that flow (a component path or a group id is not one), or an entity reference names something that isn't in its model | Declare the node, entity or field, or fix the id |
| E201 | json/yaml/table payload doesn't parse | Fix the payload content |
| E401 | A file named by \`use\` / \`import\` doesn't exist | Create it, or fix the relative path |
| E402 | Files use each other in a loop | Remove one of the \`use\` lines |
| E403 | One file used by two components | Give each component its own file |
| E404 | A component that uses a file also declares parts inline (in a file on disk) | Move the parts into the used file |
| E405 | A used file's path is absolute or leaves the repository | Use a relative path like \`./billing/billing.arch\` |
| W301 | Unknown type tag (warning) | Optional: use a catalog tag or create a custom type |
| W302 | Duplicate connection (warning) | Optional: remove one |
| W303 | Layout entry for unknown path (warning) | Ignored; entry is dropped |
| W304 | Unknown shape (warning) | Optional: use one of the shapes the message lists |
| W305 | Unknown icon (warning) | Optional: use an icon \`list_types\` lists |
| W306 | Unknown color (warning) | Optional: use a color \`list_types\` lists, or \`"#rrggbb"\` |
| W307 | A hand-off in a flow (an arrow between nodes done by two components) has no connection to travel on (warning) | Add the connection (\`a -> b\`), or fix the node's \`in\` |
| W309 | A \`src\` path doesn't exist in the repository (warning, \`archer check --code\` only) | Fix the path, or remove the line if the code is gone |
| W310 | Code imports another component's code, and no connection joins them (warning, \`archer check --code\` only) | Add the connection, or move the code to the component it belongs to |

## Capability map (vs. the human app)

Everything a human can do in the app maps to a tool: browse projects
(\`list_projects\`/\`get_project\`), create/delete projects, edit anything —
components, connections, descriptions, shapes, icons, colors, payloads, nesting, planes —
(\`update_project\` with full source), manage the custom component library
(\`create_custom_type\`/\`delete_custom_type\`), arrange the canvas
(\`auto_layout_project\`, or explicit layout entries), review history
(\`get_history\`/\`get_revision\`/\`diff_project\`), report drift (\`report_drift\`/\`get_drift\`), switch workspaces
(\`get_workspace_info\`, \`list_workspaces\`/\`use_workspace\`), read the docs' worked
examples (\`list_examples\`/\`get_example\`), export the agent spec
(\`compile_for_agent\`), and draw a project as an SVG image
(\`render_project\`: save it as a .svg file, put it in a README, or look at
it). Sharing links, members and PNG export are human-app-exclusive — point
users at the editor's Share and Export menus. When the user wants to tell the
Archer team something (a bug, a gap, an idea), \`send_feedback\` sends it as
them, like "Send feedback" in the app — only when they ask.

---

# Archer language specification (v0.2)

${LANGUAGE_SPEC}`;
