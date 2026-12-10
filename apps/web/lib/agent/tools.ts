import {
  diffDocs,
  findComponent,
  findView,
  parse,
  summarizeDiff,
  type ArchDoc,
  type ComponentNode,
  type DiffSummary,
} from "@archer/lang";
import type { ComponentEmbed, DiagramEmbed, DiffEmbed, Embed } from "./protocol";

/**
 * What the assistant can do, and how each call is carried out. Archer's MCP
 * tools (packages/mcp, via `createLocalTools`) do the reading and writing, so
 * the assistant's edits are validated and attributed exactly like an MCP
 * agent's; `show_diagram` and `show_component` are the assistant's own, and
 * only produce embeds for the chat.
 *
 * Every call is confined to the document open in the editor: `project_id` is
 * hidden from the model and filled in here, so it can't reach another
 * project even in a workspace the user can access.
 */

export interface ToolResult {
  isError: boolean;
  text: string;
}

/** What the dispatcher needs from its host; tests supply fakes. */
export interface AgentToolHost {
  /** Run an Archer MCP tool as the signed-in user, in the document's workspace. */
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  /** An Archer MCP tool's description and JSON schema. */
  describe(name: string): { description: string; inputSchema: Record<string, unknown> } | undefined;
  renderSvg(source: string, theme: "light" | "dark", view?: string): string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: "object"; [k: string]: unknown };
}

/** Archer MCP tools the assistant gets; nothing that creates, deletes, links or switches workspaces. */
export const ARCHER_TOOLS = [
  "get_outline",
  "get_part",
  "update_part",
  "get_project",
  "update_project",
  "validate_source",
  "list_types",
  "list_examples",
  "get_example",
  "get_history",
] as const;

/** Tools that save the document; each is followed by a diff embed. */
const WRITES = new Set<string>(["update_part", "update_project"]);

const SHOW_DIAGRAM: ToolDefinition = {
  name: "show_diagram",
  description:
    "Show the user a diagram inline in the chat: the architecture (omit `view`) or one view (a sequence, flow, state machine or data model) by its id. Use it to illustrate an answer or show the result of an edit. Draws the document as it is saved now.",
  input_schema: {
    type: "object",
    properties: {
      view: { type: "string", description: "A view id; omit for the architecture" },
      title: { type: "string", description: "Caption for the diagram" },
    },
    additionalProperties: false,
  },
};

const SHOW_COMPONENT: ToolDefinition = {
  name: "show_component",
  description:
    "Show the user a card for one component inline in the chat: its name, type and description. Clicking it selects the component on the canvas. Use it when you refer to specific components, especially ones you added or changed.",
  input_schema: {
    type: "object",
    properties: { path: { type: "string", description: "The component's full dot-path, e.g. backend.api" } },
    required: ["path"],
    additionalProperties: false,
  },
};

/** The model's view of a tool's schema: everything but `project_id`. */
export function withoutProjectId(schema: Record<string, unknown>): ToolDefinition["input_schema"] {
  const properties = { ...((schema.properties as Record<string, unknown> | undefined) ?? {}) };
  delete properties.project_id;
  const required = ((schema.required as string[] | undefined) ?? []).filter((r) => r !== "project_id");
  const out: ToolDefinition["input_schema"] = { ...schema, type: "object", properties };
  if (required.length > 0) out.required = required;
  else delete out.required;
  return out;
}

export function toolDefinitions(host: AgentToolHost): ToolDefinition[] {
  const archer = ARCHER_TOOLS.flatMap((name) => {
    const t = host.describe(name);
    return t ? [{ name, description: t.description, input_schema: withoutProjectId(t.inputSchema) }] : [];
  });
  return [...archer, SHOW_DIAGRAM, SHOW_COMPONENT];
}

export interface Dispatched {
  /** What goes back to the model as the tool result. */
  result: ToolResult;
  /** Shown in the chat. */
  embeds: Embed[];
  /** The saved document, after a write. */
  document?: string;
  /** Short status for the chat's tool line, e.g. "Updated backend.api". */
  label: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = (text: string, label: string): Dispatched => ({ result: { isError: true, text }, embeds: [], label });

/** The open document, read through get_project (so through the same access checks). */
async function readDocument(host: AgentToolHost): Promise<{ source: string; title: string }> {
  const res = await host.call("get_project", {});
  if (res.isError) throw new Error(res.text);
  const json = JSON.parse(res.text) as { source: string; title: string };
  return { source: json.source, title: json.title };
}

export async function dispatchTool(
  host: AgentToolHost,
  projectId: string,
  name: string,
  input: unknown,
): Promise<Dispatched> {
  const args = isRecord(input) ? { ...input } : {};
  delete args.project_id;
  // `host.call` binds the project; keep that here so the binding can't be bypassed.
  const bound: AgentToolHost = { ...host, call: (n, a) => host.call(n, { ...a, project_id: projectId }) };

  try {
    if (name === "show_diagram") return await showDiagram(bound, args);
    if (name === "show_component") return await showComponent(bound, args);
    if (!(ARCHER_TOOLS as readonly string[]).includes(name)) return fail(`Unknown tool: ${name}`, name);

    const before = WRITES.has(name) ? await readDocument(bound) : null;
    // Tools without a project_id ignore it: their zod schemas strip unknown keys.
    const result = await bound.call(name, args);
    if (result.isError || !before) return { result, embeds: [], label: labelFor(name, args, result.isError) };

    const after = await readDocument(bound);
    const diff = diffEmbed(before.source, after.source, typeof args.summary === "string" ? args.summary : "");
    return { result, embeds: diff ? [diff] : [], document: after.source, label: labelFor(name, args, false) };
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), labelFor(name, args, true));
  }
}

/** The chat's status line for a call: "running" while it runs, then done (true = failed). */
export function labelFor(name: string, args: Record<string, unknown>, failed: boolean | "running"): string {
  const target = typeof args.path === "string" ? args.path : typeof args.view === "string" ? args.view : "";
  // [while running, when done]
  const base: Record<string, [string, string]> = {
    get_outline: ["Reading the outline", "Read the outline"],
    get_part: [`Reading ${target || "a part"}`, `Read ${target || "a part"}`],
    update_part: [`Updating ${target || "a part"}`, `Updated ${target || "a part"}`],
    get_project: ["Reading the document", "Read the document"],
    update_project: ["Rewriting the document", "Rewrote the document"],
    validate_source: ["Validating a draft", "Validated a draft"],
    list_types: ["Listing component types", "Listed component types"],
    list_examples: ["Listing examples", "Listed examples"],
    get_example: ["Reading an example", "Read an example"],
    get_history: ["Reading the history", "Read the history"],
    show_diagram: [`Drawing ${target || "the architecture"}`, `Drew ${target || "the architecture"}`],
    show_component: [`Showing ${target || "a component"}`, `Showed ${target || "a component"}`],
  };
  const [running, done] = base[name] ?? [name, name];
  return failed === "running" ? running : failed ? `${done} — failed` : done;
}

async function showDiagram(host: AgentToolHost, args: Record<string, unknown>): Promise<Dispatched> {
  const view = typeof args.view === "string" && args.view.trim() !== "" ? args.view.trim() : undefined;
  const label = labelFor("show_diagram", args, false);
  const doc = await readDocument(host);
  let title = doc.title;
  if (view !== undefined) {
    const ref = findView(parse(doc.source).doc, view);
    if (!ref) return fail(`No view '${view}' in this document. Use get_outline to list its views.`, labelFor("show_diagram", args, true));
    title = ref.node.name ?? ref.node.id;
  }
  if (typeof args.title === "string" && args.title.trim() !== "") title = args.title.trim().slice(0, 120);
  const embed: DiagramEmbed = {
    kind: "diagram",
    title,
    ...(view !== undefined ? { view } : {}),
    svg: { light: host.renderSvg(doc.source, "light", view), dark: host.renderSvg(doc.source, "dark", view) },
  };
  return { result: { isError: false, text: `Shown to the user: a diagram of ${view ?? "the architecture"}.` }, embeds: [embed], label };
}

export function componentCard(doc: ArchDoc, path: string): ComponentEmbed | null {
  const parts = path.split(".").filter((s) => s !== "");
  const c: ComponentNode | undefined = findComponent(doc, parts);
  if (!c) return null;
  const full = parts.join(".");
  const within = (p: string[]) => {
    const s = p.join(".");
    return s === full || s.startsWith(`${full}.`);
  };
  return {
    kind: "component",
    path: full,
    name: c.name ?? c.id,
    ...(c.type ? { type: c.type } : {}),
    ...(c.desc ? { desc: c.desc.slice(0, 400) } : {}),
    children: c.children.length,
    connections: doc.connections.filter((k) => within(k.source) || within(k.target)).length,
  };
}

async function showComponent(host: AgentToolHost, args: Record<string, unknown>): Promise<Dispatched> {
  const path = typeof args.path === "string" ? args.path.trim() : "";
  if (path === "") return fail("Give the component's dot-path in `path`.", labelFor("show_component", args, true));
  const doc = await readDocument(host);
  const card = componentCard(parse(doc.source).doc, path);
  if (!card) return fail(`No component at '${path}'. Use get_outline to find paths.`, labelFor("show_component", args, true));
  return { result: { isError: false, text: `Shown to the user: a card for ${card.path}.` }, embeds: [card], label: labelFor("show_component", args, false) };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function describeCounts(s: DiffSummary): string {
  const parts: string[] = [];
  const add = (n: number, sign: string, what: string) => n && parts.push(`${sign}${plural(n, what)}`);
  add(s.added, "+", "component");
  add(s.removed, "−", "component");
  add(s.changed, "~", "component");
  add(s.planesAdded + s.planesRemoved + s.planesChanged, "~", "plane");
  add(s.connectionsAdded, "+", "connection");
  add(s.connectionsRemoved, "−", "connection");
  add(s.connectionsChanged, "~", "connection");
  add(s.viewsAdded, "+", "view");
  add(s.viewsRemoved, "−", "view");
  add(s.viewsChanged, "~", "view");
  return parts.length ? parts.join(", ") : "layout or wording only";
}

/** What an edit changed, for the chat; null when nothing did. */
export function diffEmbed(before: string, after: string, summary: string): DiffEmbed | null {
  if (before === after) return null;
  const d = diffDocs(parse(before).doc, parse(after).doc);
  const changes: DiffEmbed["changes"] = [
    ...d.components.map((c) => ({ kind: c.kind, what: "component" as const, label: c.path, path: c.path })),
    ...d.planes.map((p) => ({ kind: p.kind, what: "plane" as const, label: p.path })),
    ...d.connections.map((c) => ({
      kind: c.kind,
      what: "connection" as const,
      label: `${c.connection.source.join(".")} ${c.connection.arrow} ${c.connection.target.join(".")}`,
    })),
    ...d.views.map((v) => ({ kind: v.kind, what: "view" as const, label: `${v.view} ${v.id}` })),
  ];
  return {
    kind: "diff",
    summary: summary.trim() || (d.title ? `Renamed to ${d.title.to}` : "Edited the document"),
    counts: describeCounts(summarizeDiff(d)),
    changes: changes.slice(0, 50),
  };
}
