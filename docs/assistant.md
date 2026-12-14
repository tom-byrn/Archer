# In-app assistant

The editor's **Assistant** panel (the sparkle button in a stored document's
header) is a chat with Claude that can read and edit the open document. Its
edits save like any other agent's: validated, attributed in history (as
"Archer assistant"), and live on the canvas through Convex. Replies can carry
diagrams, component cards and a summary of each edit.

Sandboxes (`/sandbox/<slug>`) don't have it: there is no stored document for
it to act on.

## Setup

| Variable | Where | Required | What it does |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Web app (`apps/web/.env.local`, Vercel) | Yes | Anthropic API key for the assistant. Server-only; never sent to the browser. Without it the route answers 503 and the panel says the assistant isn't set up. |
| `ANTHROPIC_MODEL` | Web app | No | Model id; default `claude-sonnet-5-5`. |
| `ARCHER_SERVICE_SECRET` | Web app and Convex | Yes | The same secret the hosted MCP route uses (see `docs/mcp.md`); the assistant's tools reach Convex with it. |

## How it works

```
components/agent/AgentPanel.tsx ──POST /api/agent──▶ app/api/agent/route.ts
  (chat, embeds)        ◀── NDJSON AgentEvents ──    Clerk session → userId
                                                     lib/server/agent.ts (Claude loop)
                                                     lib/agent/tools.ts (dispatch)
                                                        │
                                                        ▼
                                          @archer/mcp/local → the MCP tool handlers
                                          (service credential, pinned workspace) → Convex
```

- **Wire contract**: `lib/agent/protocol.ts`. The request carries the
  workspace and document ids, the conversation as plain text turns, and what
  the user is looking at (open view, selection). The response streams
  newline-delimited `AgentEvent`s: text deltas, tool status lines, embeds,
  the saved document after an edit, an error, done.
- **Tools**: the assistant gets a subset of Archer's MCP tools (`get_outline`,
  `get_part`, `update_part`, `get_project`, `update_project`,
  `validate_source`, `list_types`, `list_examples`, `get_example`,
  `get_history`), called in-process through `createLocalTools`
  (`packages/mcp/src/local.ts`): the same handlers and validation as `/mcp`,
  without a transport. Two more tools produce embeds: `show_diagram` (the
  architecture or a view, drawn by `lib/svg.ts` / `lib/viewSvg.ts`) and
  `show_component` (a card that selects the component when clicked). Every
  write is followed by a `diff` embed.
- **Prompt**: short assistant instructions plus the full MCP agent guide
  (language spec included) as a cached system block, then the document's
  title, open view and selection.

## Security

- The route requires a signed-in Clerk session (middleware and the route).
- Tools act as that user with the service credential, pinned to the
  document's workspace; Convex's `requireWorkspace` enforces their role, so a
  viewer's edit is refused.
- `project_id` is hidden from the model and filled in server-side: the
  assistant can only act on the open document, not other projects in the
  workspace. Tools that create, delete, link or switch workspaces aren't
  offered.
- Embeds are structured data checked on the client (`parseEmbed`); diagram
  SVG is shown as an `<img>` data URL, so it can't run script. Text is
  rendered with `components/Markdown.tsx`, never as HTML.
- Requests are capped (40 turns, 8,000 characters each, 12 tool rounds per
  reply). There is no per-user rate limit or spend cap yet.
