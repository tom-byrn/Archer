# Archer — agent conventions

Archer is an architecture canvas that compiles to/from an agent-readable
language (`.arch` files). pnpm monorepo, TypeScript throughout:
`packages/lang` (the language: parser/validator/formatter/layout/transforms —
pure TS, no app deps), `packages/catalog` (component types + glyphs),
`packages/mcp` (the MCP tools the app serves at `/mcp`, `docs/mcp.md`),
`packages/cli` (the published `archer` binary — check/fmt/init/login/
workspace/push/pull + `archer mcp`, a stdio relay; validates with
`mcp/src/analysis.ts` and does everything else through the hosted `/mcp`
tools, signed in with the same OAuth flow agents use; bundled with tsup,
`docs/cli.md`),
`apps/web` (Next.js 15 App
Router + React Flow + Convex).

- Run: `pnpm dev` from the repo root starts Convex and Next together
  (`apps/web` script `dev:all`). NEVER run `npx convex …` from the repo
  root — it scaffolds a second, empty Convex project there and pushes empty
  functions to the dev deployment. Use `pnpm convex <args>` (root alias) or
  run the CLI inside `apps/web`. Local dev targets the cloud dev deployment
  `keen-iguana-117`; production is `greedy-goldfinch-347` (`--prod`).
- Auth: Clerk (GitHub login) via `ConvexProviderWithClerk`; Convex validates
  Clerk JWTs (`convex/auth.config.ts`, template "convex"). Workspaces:
  personal (id == Clerk user id, owner) and team (`workspaces` rows, roles
  owner/editor/viewer via `members`, invites by email). Every workspace-scoped
  Convex function calls `requireWorkspace(ctx, workspaceId, serviceKey?, need)`
  from `convex/access.ts` — queries need viewer, document mutations editor,
  member/workspace management owner. Every caller is a user; there are NO
  API keys (removed — don't reintroduce per-workspace secrets). Browsers use
  the Clerk JWT; agents and the CLI come through the hosted MCP route.
  Public share links: `documents.publicSlug` → `/share/<slug>` (viewer UI) and
  `/share/<slug>/image.svg` (server-rendered SVG from `lib/svg.ts`). Pre-auth
  anonymous workspaces are claimed on first sign-in (`workspaces.claimLegacy`);
  `admin:transferWorkspace` (internal, CLI only) moves data between
  workspaces. Env: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` in
  `.env.local`, `CLERK_JWT_ISSUER_DOMAIN` on the Convex deployment. Deploy
  runbook: `docs/deploy.md`.
- Project limit: an account owns at most 15 projects (`PROJECT_LIMIT` in
  `convex/limits.ts`). The account is the owner of the workspace a document
  is made in, so an editor's documents in a team workspace count against its
  owner, and the count covers the owner's personal workspace plus every team
  workspace they own. `projectQuota` is the one check, run in the only two
  places that insert documents (`documents.create`, `repoSync.create`);
  `documents.quota` lets the dashboard disable its create buttons and say
  why. Accounts already over the limit keep their documents. The admin (the
  person `lib/admin.ts` names) has no limit: their Clerk user ids, one per
  Clerk instance, are hard-coded in `convex/limits.ts`, since Convex sees only
  a user id on the service path. An error meant for users must be a
  `ConvexError` carrying the sentence: production Convex redacts a plain
  `Error`'s message to "Server Error". The MCP tools, the GitHub routes and
  `/new` show a string `ConvexError`'s data as written.
- Hosted MCP: `apps/web/app/mcp/route.ts` serves the MCP server at `/mcp`
  (Streamable HTTP, stateless). Auth is MCP-standard OAuth with Clerk as the
  authorization server (dynamic client registration is ON in the Clerk
  instance); discovery docs live under `app/.well-known/*`. The route verifies
  the bearer token, then calls `handleRemoteRequest` from `@archer/mcp/remote`
  — the web app must NOT import `@modelcontextprotocol/sdk` itself (two SDK
  copies, one per zod peer, do not interoperate). Tools reach Convex with a
  server-only service credential `svc_<ARCHER_SERVICE_SECRET>.<userId>` passed
  in the functions' `apiKey` argument (legacy name; `convex/access.ts` →
  `effectiveUser`); the same secret must be set on the Convex deployment and
  in the web env. `registerArcherTools(server)` registers 30 tools (`get_outline`/`get_part`/`update_part` read and write one component or view: `packages/lang/src/part.ts`); `render_project` draws
  with `lib/svg.ts`, which the route passes in (`handleRemoteRequest(…, {
  renderSvg })`), since the renderer lives in the web app. The CLI
  (`archer login`) runs the same OAuth flow as any MCP client (DCR + PKCE +
  localhost redirect, client name "Archer CLI"), stores the session in
  `~/.archer/auth.json`, and calls the tools; the JSON shapes it reads are
  typed in `mcp/src/contract.ts` and built with `satisfies` in `server.ts`.
  `packages/cli/test/account.test.ts` runs the CLI end to end against a
  stand-in OAuth server + the real tools over a fake Convex.
- GitHub: documents can link a repo + branch (`documents.repo`). With
  `repo.path` set the document is *stored in* that `.arch` file — repo sync,
  `docs/repo-sync.md`: the file on the branch is the truth, the document its
  working copy (the draft is whatever differs from `repo.base`), and the file
  holds architecture only (no layout block; positions stay in Archer). Rules
  in `lib/repoSync.ts` (pure), the engine in `lib/server/repoSync.ts` (routes
  `app/api/github/{files,projects,link,sync,publish,webhook}`), Convex side
  `convex/repoSync.ts`, three-way merge `packages/lang/src/merge.ts`. Linking
  and importing are server-only (`requireServiceUser`) because the server
  first checks the user's own GitHub read access; the push webhook
  (`GITHUB_WEBHOOK_SECRET`; optional GitHub App `GITHUB_APP_ID` +
  `GITHUB_APP_PRIVATE_KEY`) finds documents with the bare server credential
  (`requireServer`; the admin dashboard is its only other user) and then acts as each document's linking
  user. ALL GitHub REST calls go through `apps/web/lib/githubApi.ts` (pure
  client) via `apps/web/lib/server/github.ts` (token = the user's Clerk GitHub
  OAuth token from `getUserOauthAccessToken(userId, "github")`, or the App's
  installation token); routes live under `app/api/github/*`. A component's `src`
  repo paths open in the code viewer (`components/SourceViewer.tsx`, in the
  code popout; "View code" in the inspector): `/api/github/source` reads a file
  or folder with the viewer's own GitHub token (`getSource`; binary and >1 MB
  files are left out), and `lib/sourceLanguage.ts` picks the grammar from
  CodeMirror's language data, one lazily loaded chunk per language, colored by
  `sourceHighlightStyle` (the `--tok-*` tokens). Clerk's default
  GitHub scopes read public repos only — private repos (and publishing) need
  the `repo` scope on the Clerk GitHub connection.
- PR walkthroughs (`docs/repo-sync.md`): a `pull_request` opened, synchronize
  or reopened into a stored document's branch gets one comment per document
  (hidden marker `<!-- archer:walkthrough <id> -->`, edited in place, never
  duplicated): the diagram at the head with the changes marked, the list of
  changes with each component that exists in Archer linked (`componentLink`),
  and a link to the document. Links go to the share page when the document is
  shared, else to `/documents/<id>`. Changes are measured from the merge base.
  It posts as the App when installed, else as the linking user. The diagram
  comes from the public `/api/github/walkthrough` route, signed with an HMAC of
  `ARCHER_SERVICE_SECRET`, which re-reads both commits and draws with
  `renderArchSvg(…, { diff })`, the editor's diff marks. Rules in
  `lib/repoSync.ts` (`changeDiagram`, `walkthroughComment`), engine
  `walkthroughPullRequest` in `lib/server/repoSync.ts`.
- Landing page: `app/welcome` (static) renders `components/landing/*`.
  `middleware.ts` rewrites `/` to `/welcome` for signed-out visitors; signed-in
  users get the dashboard at `/`. The sandbox is the real `ArchCanvas` in
  `embedded` mode on a local `useArchDoc` (no Convex), lazy-loaded so React
  Flow stays out of the first paint. Its tabs (`SandboxTabs`) open the
  sample's views in the canvas's place (`SandboxView`: the flow canvas fitted
  to the box, a data model shrunk to fit); a flow plays there through
  `lib/playback.ts`, shared with the editor, and the code pane lights the
  open view's block and what's selected or playing (`lib/sourceLines.ts`).
  The sample (`lib/landingSample.ts`) keeps one view of each kind, hands off
  along its connections and fits a desktop sandbox
  (`test/landingSample.test.ts`). The Flows feature section (`#flows` in
  `Features.tsx`) draws that sample's checkout flow in plain HTML
  (`FlowPreview.tsx`, `landing-flow-*` in `landing.css`, the look of
  `flow.css`): choosing a way at its decision lights that path, and it links
  to `/sandbox/acme#view=checkout`. Absolute URLs come from `lib/site.ts`
  (`NEXT_PUBLIC_SITE_URL`, default `https://tryarcher.dev`). Outside the
  sandbox (`Sandbox*.tsx`, `SandboxLoader.tsx`, `SourcePane.tsx`) the landing
  sets nothing in monospace and draws nothing as a terminal, code block or
  snippet: no `mono`, `font-mono` or `--code-bg` (`test/landingMono.test.ts`).
- Docs: `/language` (the spec) and `/language/examples` (worked examples from
  `packages/mcp/src/examples.ts`, which agents also read through the MCP
  tools `list_examples`/`get_example`). Example sources must stay canonical
  and validate clean — `apps/web/test/examples.test.ts` enforces it, so the
  code shown, the diagram (`lib/svg.ts`, prerendered at
  `/language/examples/<slug>/{light,dark}.svg`, and each view below it at
`/language/examples/<slug>/views/<id>/{light,dark}.svg`), the editor copy and what
  agents read always agree. "Open in sandbox" goes to
  `/sandbox/<slug>` (see Editor sessions). "View code" opens the source in
  the editor's code popout (`components/CodeDialog.tsx`, shared with
  `CodePane`), highlighted on the server by `lib/highlightArch.ts` so the page
  never loads CodeMirror. `/new?example=<slug>`, which copies
  the example into the selected workspace (reusing an untouched earlier copy),
  still works but nothing links to it.
- MCP and CLI docs: `/docs/mcp` and `/docs/cli` render `docs/mcp.md` and
  `docs/cli.md` at build time (`lib/docs.ts`), up to their
  `<!-- site:end -->` marker; what follows it is for contributors. Headings
  get GitHub's ids and `.md` links map to the pages, so links between the
  docs work in the repo and on the site (`apps/web/test/docs.test.ts` checks
  every anchor). The MCP page's tool reference is generated, between the
  `<!-- tools:start/end -->` markers, from the registered tools
  (`@archer/mcp/reference`: `describeServer`, plus `TOOL_GROUPS`/`TOOL_DOCS`
  with an example call per tool). `packages/mcp/test/reference.test.ts`
  fails until a new tool is documented there, and runs every example against
  a fake backend; `packages/cli/test/docs.test.ts` checks `docs/cli.md`
  covers `archer --help`.
- Code check: `archer check --code` compares a document with the code its
  `src` paths name (`docs/cli.md`). The pure half is
  `packages/lang/src/drift.ts` (`checkDrift(doc, graph)`, no filesystem): each
  file belongs to the component with the longest covering `src` (a tie goes to
  the deeper one); `W309` is a `src` path that doesn't exist under the root;
  `W310` is an import between two components' code that no connection
  carries (one end on each side's lineage: the component, an ancestor or a
  nested part; either direction, any arrow). `unbacked` lists connections
  whose two ends own code but share no import: the CLI prints them as a hint,
  since calls over the network look the same. The filesystem half is
  `packages/cli/src/codeGraph.ts`: files from `git ls-files` (else a walk), a
  JS/TS import scanner, and a resolver for relative paths, `tsconfig.json`
  `paths`/`baseUrl` and workspace packages (`dist/` back to `src/`). Keep it
  dependency-free. `--report` maps the findings onto the `report_drift` tool
  (`W309` → `missing`, `W310` → `changed`), so they draw on the canvas like
  agent-reported drift. `validate()` never emits W309 or W310 (spec §8).
  `--strict` makes `check` fail on any warning.
- Agent skill: `skills/archer/SKILL.md` (Agent Skills format, under 150 lines)
  teaches coding agents to keep a repository's `.arch` file true to the code:
  when to edit it, the rules agents get wrong, `archer check`/`fmt`,
  `check --code`, PR comments and deep links. It installs with
  `npx skills add https://tryarcher.dev --skill archer`. The site serves the
  same file, prerendered: `/.well-known/agent-skills/index.json`
  (agentskills.io discovery 0.2.0, sha256 digest) and
  `/.well-known/agent-skills/archer/SKILL.md`; the name, paths and install
  command are in `lib/agentSkill.ts`. `/llms.txt` (`app/llms.txt/route.ts`,
  static, public in `middleware.ts`) lists the docs for agents.
  `apps/web/test/agentSkill.test.ts` fails when the skill or llms.txt names a
  CLI command or option missing from `archer --help`, an unregistered MCP
  tool or a path with no route, or when the served digest stops matching.
- Editor sessions: `components/Editor.tsx` takes a `session` — a stored
  document (`kind: "document"`: autosave, history/drift, share, export, repo
  link, account menu) or a sandbox (`kind: "sandbox"`: in memory only). The
  sandbox is `/sandbox/<slug>` (public, prerendered per example;
  `components/SandboxEditor.tsx`): the same editor, with custom types from
  `useLocalLibrary`, and leaving the page discards every edit. Anything new
  that saves, shares or exports goes behind `stored` in the editor so the
  sandbox never gets it; everything else reaches the sandbox automatically.
  The editor opens in view mode: read-only canvas, code and inspector, no
  components sidebar, add, re-layout or undo. The header's Edit button (or
  `E`) enters edit mode and opens the components sidebar (it hides itself;
  a "Components" button on the canvas brings it back; the header never
  changes width on the left), where everything edits and selecting opens the
  inspector's form directly; Done leaves it. Empty documents and the
  walkthrough open in edit mode. Gate new editing affordances on `editable`.
  The editor owns the canvas selection (component and plane paths + connection
  keys) and `ArchCanvas` mirrors it onto React Flow's `selected` flags; edits
  that span several components (copy/paste fragments, duplicate, group on a
  plane, nest, partial re-layout, re-pointing an edge) are pure transforms in
  `packages/lang`
  (`transform.ts`), run through `useArchDoc`'s `mutate`/`mutateWith`. The
  clipboard format is plain `.arch` text (`extractFragment`/`insertFragment`).
- Reach and deep links: `apps/web/lib/reach.ts` (pure) answers what a
  component depends on and what depends on it: `reach(doc, path,
  "up"|"down"|"both")` returns the component paths and connection keys on the
  way. It starts from the component and everything nested in it, follows `->`
  one way and `<->`/`--` both ways, and is transitive; from a reached path a
  connection continues when its near end is that path, nested in it, or an
  ancestor of it. The editor owns one `trace: { path, direction } | null`: it
  ends when the selection moves, on Esc and when playback starts. Controls:
  the inspector's Trace section and the canvas's `TraceBar`
  (`components/Trace.tsx`), and ⌘K. The canvas takes `highlightedEdges` (a set
  of connection keys) and `spotlightNodes` (paths; a `ctx:<path>` node lights
  by its outside path). `lib/deepLink.ts` is the URL hash grammar (`#view=`,
  `#in=`, `#c=`, `#conn=`, `&trace=`), pure, also used by server code that
  writes links (`componentLink`); `lib/useDeepLink.ts` keeps it in step with
  the editor and `DocumentViewer` (applied on mount and `hashchange` after
  `resolveLink` drops what the document lacks, written with
  `history.replaceState`). Never `useSearchParams`: the hash keeps the
  prerendered sandbox and share pages static. "Copy link to here" is in ⌘K,
  the trace bar, the viewer's Export menu and the Share dialog.
  `apps/web/test/e2e/traceLinks.mts` checks it in a browser against `reach`
  (run by hand against a dev server; not part of `pnpm test`).
- Samples: "From sample" on the dashboard opens `components/SampleDialog.tsx`,
  a gallery of `lib/samples` (one module per source, listed with its title
  and blurb in `lib/samples/index.ts`). Choosing one saves the source as a new
  document verbatim, so like the docs examples, samples stay canonical and
  validate clean — `apps/web/test/samples.test.ts` enforces it.
- First-run walkthrough: new accounts (no `onboarding` row, nothing in the
  personal workspace) get a tour on the dashboard that ends on "New
  document", which makes "My first architecture" and continues in its editor
  (add two components, move one, connect them, open the code). Skip ends it
  for good. Steps are `lib/onboarding.ts` (pure, `test/onboarding.test.ts`),
  drawn by `components/Tour.tsx`, which rings elements marked
  `data-tour="<target>"`; state is `convex/onboarding.ts`. Stored documents
  only, never the sandbox.
- Catalog (`packages/catalog`): two kinds of type. Vendor-neutral building
  blocks (`@load_balancer`, `@rate_limiter`, `@cache`, `@llm`…) are grouped by
  concern (generic, ai, network, compute, storage, messaging, data,
  observability, security, platform, topology, patterns) and slate
  `#64748b`, except the AI & agents group (`ai`), which shares one violet;
  real technologies use their brand color and a vendor group (ai_platforms,
  aws, gcp, azure, vercel, databases, infra, saas). The palette lists the
  neutral groups first, in `NEUTRAL_NAMESPACES` order
  (`components/Palette.tsx`) — a new namespace needs a label in
  `NAMESPACE_LABELS` there. Tags and glyph keys end up in saved documents
  and custom types: add freely, never rename or remove one.
- Logos: a real technology's type can name a `logo`, a key into `LOGOS`
  (`@archer/catalog/logos`, generated by `scripts/logos.ts`), drawn instead of
  its glyph. One-colour logos are Simple Icons / Lobe Icons marks painted in
  the brand color; multicolour ones are full-colour artwork (Lobe Icons, SVG
  Logos) drawn as is; AWS services use AWS's own Architecture Icons, unchanged
  (`vendor/aws`, CC BY-ND 2.0, credited at the foot of the palette). Never
  recolor, crop or trace a vendor's icon, and never take one from a pack that
  relabels vendor artwork (theSVG, SVG Logos' AWS set, Iconify's `gcp`). Brands
  whose owners require permission or have refused it keep their glyph, with
  the reason in `NO_LOGO` (OpenAI, Slack, Twilio, Docker, Cloudflare,
  HashiCorp, PostgreSQL, MySQL, Apple, and Google and Azure until their
  official icon sets are vendored); `catalog.test.ts` fails until a new vendor
  type has a logo or a reason. Logos show only under a `LogoProvider`
  (`components/logos.tsx` in the editor, viewer, dashboard and landing page)
  and in `renderArchSvg(…, { logos })` for share and docs images. The landing
  page and its embedded editor use the same lazy provider as the app. Keep
  glyphs on the OG image and for custom types. The logo chunk (~190 KB
  gzipped, mostly AWS's PNGs) loads after first paint.
- Shapes: a component's `shape` (spec §3.3; `shape cylinder` in its body) is,
  with planes, a visual field outside `layout`, so agents and repo files carry it.
  The names live in `packages/lang/src/shapes.ts` (`SHAPES`, `SHAPE_INFO`,
  `SHAPE_GROUPS`; add freely, never rename or remove one — documents store
  them; an unknown one is `W304` and draws as a box). `SHAPES` is in picker
  order, group by group (basic, people, apps & devices, network & security,
  compute, data & storage, messaging & monitoring), and the spec's §3.3 table
  lists them the same way (`packages/mcp/test/languageSpec.test.ts` fails
  until it does). How each looks is `apps/web/lib/shapes.ts`: pure geometry
  for any box size (outline paths, label area, edge-anchor insets), shared by
  the canvas (`ArchShapeNode` in `components/nodes.tsx`), `lib/svg.ts` and
  the pickers (`components/ShapePicker.tsx`: the inspector's dropdown, which
  "Change shape…" opens directly, and the palette's Shapes group), so all of
  them draw the same thing. A component with nested components keeps its
  shape; planes have none.
- Icons: a component's `icon` (spec §3.3; `icon shopping_cart` in its body)
  replaces its type's glyph or logo; an untyped component without one shows
  no icon. The names are the glyph keys plus ~380 more Phosphor icons in
  snake case, grouped for the picker (`ICON_GROUP_SOURCES` in
  `packages/catalog/scripts/glyphs.ts`, generated into
  `@archer/catalog/icons`; add freely, never rename or remove one). The
  language keeps any name as written; validators pass `knownIcons` for `W305`.
  The inspector's picker is `components/IconPicker.tsx` ("Change icon…" opens it).
- Colors: a component's `color` (spec §3.3; `color green` or `color "#b45309"`)
  replaces its type's color: its icon is drawn in it and its card or shape
  takes a tint (`arch-card-colored` / `arch-shape-typed`); logos keep their own
  colors, and planes have none. The palette is `packages/lang/src/colors.ts`
  (`COLORS`, `COLOR_HEX`, `resolveColor`; add freely, never rename or remove
  one); anything else that isn't `#rrggbb` is `W306`. `toFlow` passes the
  resolved hex as `data.color`, beside the type's `accent`. The inspector's
  picker is `components/ColorPicker.tsx` ("Change color…" opens it).
- Several files (spec §2.2): a component can keep its inside in another
  `.arch` file (`use "./billing/billing.arch"` in its body, or
  `import "./billing/billing.arch" as billing`). Everything in the app works
  on the document put together (`expandFiles` in `packages/lang/src/files.ts`):
  the component carries its contents inline *and* its `use`, so `splitFiles`
  can write each piece back (a connection or view goes in the deepest file
  that holds all of it; paths never change). `checkFiles` validates file by
  file (the CLI's `check`/`push`/`pull` use it via `analyzeFiles` in
  `mcp/src/analysis.ts`); `moveToFile`/`moveInline` re-point nested `use`
  paths. Repo sync reads and publishes every file (`readDocFiles`,
  `commitFiles` — one commit for many files; `repo.base.blob` is a
  fingerprint of the set). Editor: the code view has a tab per file
  (`CodePane`, root = `repo.path` or `architecture.arch`), nodes show a file
  chip, the breadcrumb names the file, the inspector has "Stored in", and
  "Move to its own file…" (`FileDialog`). Pasting a component drops its
  `use` (the original keeps the file).
- Planes and nesting (spec §3.1, §3.4, language v0.2): a `plane` is a titled
  region of a canvas, for readers only. It is transparent to paths (`api` on
  plane `backend` is still `api`), never a connection endpoint (`E101`), and
  shares its scope's ids with the components. The AST keeps components flat per
  scope with `plane?: string`; `planeTree(scope)` (`packages/lang/src/scope.ts`)
  resolves membership and the canonical order. Any component can hold
  components: its canvas draws it as a box with a count badge, and opening it
  (double-click; the editor's `focus`) shows its own canvas, with the outside
  components its parts connect to as context nodes (`ctx:<path>`,
  `lib/toFlow.ts`). Layout is per canvas and an `at` is relative to the plane
  an item sits on (`canvasAt` adds them up). A drop onto a component nests,
  onto a plane puts it there (`lib/dropTarget.ts`). Planes never collapse:
  there is no plane-to-component conversion (a component with parts can become a
  plane, not the reverse), so keep the two concepts apart. There is no
  support for older language versions: there are no users yet, so change the
  grammar freely.
- Views (spec §6): two kinds, after the connections. A `flow` is the one
  behavioural view: what a sequence diagram, an activity diagram and a state
  machine would each say (there are no `sequence` or `states` blocks; they
  are `E001`). Its nodes are `start`, `step`, `decision`, `state`, `end` and
  `note`, each optionally `in <component path>` with a body of `icon`,
  `color`, `desc`; its arrows join node ids (`->` then/call, `-->` reply,
  `~>` async, `--` tie, each with an optional `@type` and `: "label"`); a
  `group <id> "Name" { … }` frames some nodes (one level). `entities` is a
  store's data model (`on <path>`; one field per line, `-> entity.field`
  references). The AST has `flows` and `models`; views share one id
  namespace (`E002`), name components by path (`E101`) and resolve their own
  arrows and references (`E102`); `W307` warns on a hand-off between two
  components that no connection carries (ties and arrows into an `end` are
  exempt). Helpers: `packages/lang/src/flow.ts` (reading order, numbers,
  `flowStart`, `edgeHandoff`) and `views.ts`; edits are transforms in
  `transform.ts` (nodes and groups by id, arrows by index). Any transform
  that changes component paths must call `remapViewPaths` beside its
  connection rewrite. The formatter never reorders a view's contents; diff
  reports `views`, and merge takes each view whole by id. In the editor a
  view is a place, not a tab: the header's `ViewSwitcher` (after the title)
  moves between the architecture and every view, and "New view…"
  (`NewViewDialog`) makes one.
- Flow canvas: `components/FlowCanvas.tsx` (React Flow, styles in
  `flow.css`) draws a flow as cards, not UML and not swimlanes: every node
  carries the icon and colour of the component that does it
  (`lib/flowLook.ts`: the component's own colour, else its brand colour, else
  one from `CAST_COLORS`, since the neutral slate and black brands would make
  every card alike). Geometry is `lib/flowLayout.ts`, pure and shared with
  the SVG renderer: with nothing placed a flow reads top to bottom, each
  node's first arrow carrying straight on below it and the others branching
  right (so the path written first is the spine), groups as titled regions,
  notes beside what they are tied to; arrows are right-angled, go round the
  boxes and spread along a node's side. Editing, all behind `editable`: drag
  (the whole flow is then pinned: `placeViewNodes`), pull an arrow from a
  handle onto a node (new arrow) or onto empty canvas (new joined step),
  double-click to rename or to add a step, Tab for the next step,
  Delete, and the toolbar (Step, Decision, State, End, Note, Group, Tidy,
  Play). Nothing is drawn on a node to add from it. The selection is one
  string the editor keeps (`lib/viewKeys.ts`:
  `n:<id>[,<id>…]`, `e:<index>`, `g:<id>`); `FlowInspector` edits what it
  names. Playing (`PlaybackBar.tsx`'s `FlowPlayBar`, rules in
  `lib/playback.ts`) walks the flow node by node on the flow's own canvas
  only, never on `ArchCanvas`: one fixed-width bar (back, play, next, the
  current step, close) and, at a fork, a "Which way?" list above it; the
  editor owns the walk (`flowPlay`). Playing shows with colour and opacity
  alone: an outline on the current node, the arrow it came along filling
  in, the rest faded. No node scales, bounces, lifts or glows. Who takes
  part is a legend in the canvas's top-left corner; pressing a name
  spotlights its nodes. Data models: `ViewCanvas` + `ViewDiagrams` (geometry
  `lib/graphLayout.ts`) and `ViewInspector`. A dragged node of either kind
  is kept in the layout block as `view <id> { <node>: { at: [x, y] } }`
  (top-left in 20px cells, `VIEW_CELL`; `ArchDoc.viewLayout`). Outside the
  editor, views draw through `lib/viewSvg.ts` (`renderViewSvg`, same
  geometry and look): `/share/<slug>/image.svg?view=<id>`, MCP
  `render_project` with `view`, and the editor's Export → Download SVG; the
  share viewer (`DocumentViewer`) and the landing preview (`SandboxView`,
  `embedded`) show the same canvas read-only. "In flows" / "In views" in the
  inspector (`components/InFlows.tsx`) reach the editor through
  `ViewNavContext`, so they only show inside the editor.
- Admin dashboard: `/admin-dashboard` (linked from nowhere) is for one person,
  hard-coded in `lib/admin.ts` (`isAdmin`: verified email
  tombyrne788@gmail.com or verified GitHub login tom-byrn — a code change, not
  an env var, widens it). Everyone else gets a 404: every page under
  `app/admin-dashboard` calls `requireAdmin()` (`lib/server/admin.ts`)
  itself, not just the layout. Data: Clerk's user list plus
  `convex/adminDashboard.ts` queries, which take the bare server credential
  (`requireServer`) — no browser can call them. The numbers are computed by
  `lib/adminMetrics.ts` (pure; definitions and tests in `test/admin.test.ts`)
  and drawn by client views in `components/admin/*` (charts use the `--viz-*`
  tokens). Usage is recorded for it: `components/UsageBeacon.tsx` (mounted in
  `Providers`) sends `usage.heartbeat` for signed-in tabs (visible, non-idle
  time → `sessions`), and the `/mcp` route records each tool call
  (`lib/server/usage.ts` → `usage.recordToolCall` → `toolCalls`) after
  responding. Feedback: "Send feedback" beside Docs in the dashboard footer
  (and at the foot of the editor's components sidebar, stored documents only)
  opens `components/FeedbackDialog.tsx` → `feedback.send` (`feedback` table),
  listed with its sender on the Feedback tab (`adminDashboard.feedback`).
  Agents send it with the MCP tool `send_feedback` (only when the user asks;
  stored with path `/mcp` and the agent's name as the device).
  Read-only canvases reuse `DocumentViewer`
  (`/admin-dashboard/canvas/<id>`, `?rev=<revisionId>` for a past version).
- Brand kit: `/branding` (signed-in only, deliberately linked from nowhere —
  keep it that way) shows the logo, colors, type, radii, icons and ui.tsx
  primitives. Values are parsed from `app/globals.css` at build time
  (`lib/brand.ts`); a new color token appears under "Other" until it gets a
  role in `COLOR_GROUPS` (`apps/web/test/brand.test.ts` fails until it does).
- UI conventions (`apps/web`): all colors, radii and text sizes come from the
  tokens in `app/globals.css` (exposed as Tailwind utilities: `bg-surface`,
  `text-ink-2`, `border-line`, `rounded-md`, `text-sm`…). Never use the raw
  Tailwind palette (`slate-*`) or `dark:` variants — dark mode is handled by
  the tokens. The theme is `data-theme="light|dark"` on `<html>`: the
  viewer's System/Light/Dark choice (localStorage, `lib/theme.ts`; toggle in
  the site header, setting in the account menu), resolved before first paint
  by the inline script in `app/layout.tsx`. Theme controls call
  `switchTheme(choice, button)`, which animates the change: a view
  transition, the new theme spreading from the button in a circle (CSS in
  `globals.css`); a plain switch without support or with reduced motion. Key
  CSS on `:root[data-theme="dark"]` and code on `useIsDark()`, never on
  `prefers-color-scheme`. Never mark a card, node or panel with a coloured
  stripe or darker band down one edge (the accent-bar look): carry a colour
  with the icon, a tinted border and a tinted fill instead. Build controls
  from `components/ui.tsx` (Button,
  IconButton, Input, Menu, Dialog, Section, PropertyRow, Chip, Icon). An icon
  that changes on click (copy → check) is a `SwapIcon`, which animates the
  swap; never a bare ternary between two icons. The button's label stays as
  it is (no Copy → Copied), so the icon alone confirms and nothing resizes. Icons
  are Phosphor: UI icons are `@phosphor-icons/react` (bold) behind `Icon` —
  add a name there, don't import Phosphor elsewhere (`GitHubMark` stays
  GitHub's own mark on purpose); component glyphs are Phosphor paths
  generated into `packages/catalog/src/glyphs.ts` by `scripts/glyphs.ts`
  (strings, so `lib/svg.ts` and the OG image can draw them). Code editing
  goes through `components/CodeMirror.tsx`. Markdown people wrote (markdown
  and table payloads, read-only) renders through `components/Markdown.tsx`:
  marked's tokens straight to React, never an HTML string. React Flow chrome
  lives in `components/canvas.css`.
- Language/product specs live in `docs/`; keep `docs/language-spec.md` in
  sync with its copies (`packages/mcp/src/languageSpec.ts`,
  `apps/web/lib/languageSpec.ts`) when the grammar changes — tests fail until
  they match it exactly.
- Auto-layout: `autoLayout` (`packages/lang/src/layout.ts`) arranges a doc
  with no positions (or `{ reset: true }`) with the layered engine in
  `layered.ts` (solver: `simplex.ts`); otherwise it keeps positions and places
  new components next to their neighbours. Edges are drawn by
  `apps/web/lib/edgeRoute.ts` for both the canvas (`toFlow`) and `lib/svg.ts`
  — route through it so the two stay identical.

## Context.dev

One API for web data (scraping, search, extraction, brand intelligence).

- **Env var**: `CONTEXT_DEV_API_KEY` in `apps/web/.env.local` (gitignored;
  template in `apps/web/.env.example`). Server-side secret — must never reach
  a client bundle. Keys: https://www.context.dev/dashboard/api-keys
- **SDK**: `context.dev` (npm), installed in `apps/web`.
- **Wrapper**: `apps/web/lib/server/contextdev.ts` — ALL Context.dev calls go
  through this module; never call the SDK/REST elsewhere. No user-facing
  path uses it today.
- **Endpoints used**:
  - `GET /web/styleguide` (10 credits) — one-off design-system extraction
    (`apps/web/scripts/fetch-styleguide.ts`); sourced Archer's theme tokens
    from mintlify.com. Docs:
    https://docs.context.dev/api-reference/brand-intelligence/styleguide
- Adding more Context.dev features? Extend the wrapper, read the endpoint's
  docs page first (https://docs.context.dev — append `.md` for markdown), and
  mind credit costs; results are cached server-side by Context.dev (pass
  `maxAgeMs` only when freshness matters).
