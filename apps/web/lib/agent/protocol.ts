/**
 * The in-app assistant's wire contract, shared by the route (app/api/agent)
 * and the chat panel (components/agent). The route streams newline-delimited
 * JSON `AgentEvent`s; rich content arrives as structured `Embed`s that the
 * model asks for through tools, never parsed out of its prose.
 */

/** One turn of the conversation as the client keeps it. */
export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

/** POST /api/agent */
export interface AgentRequest {
  workspaceId: string;
  documentId: string;
  /** Oldest first; the last one is the user's new message. */
  messages: ChatTurn[];
  /** What the user is looking at, so "this" and "here" resolve. */
  context?: { view?: string; selection?: string };
}

export interface DiagramEmbed {
  kind: "diagram";
  title: string;
  /** A view id; absent for the architecture. */
  view?: string;
  /** Rendered server-side by lib/svg.ts / lib/viewSvg.ts; shown as an <img>, never inlined. */
  svg: { light: string; dark: string };
}

export interface ComponentEmbed {
  kind: "component";
  /** Full dot-path; clicking the card selects it on the canvas. */
  path: string;
  name: string;
  type?: string;
  desc?: string;
  children: number;
  connections: number;
}

export interface DiffEmbed {
  kind: "diff";
  /** The edit's one-line summary, as recorded in history. */
  summary: string;
  /** e.g. "+1 component, +2 connections". */
  counts: string;
  changes: { kind: "added" | "removed" | "changed"; what: "component" | "plane" | "connection" | "view"; label: string; path?: string }[];
}

export type Embed = DiagramEmbed | ComponentEmbed | DiffEmbed;

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; id: string; name: string; status: "running" | "ok" | "error"; label: string }
  | { type: "embed"; embed: Embed }
  /** The document after an edit the assistant saved (the canvas also gets it live from Convex). */
  | { type: "document"; source: string }
  | { type: "error"; message: string }
  | { type: "done" };

export const encodeEvent = (e: AgentEvent): string => `${JSON.stringify(e)}\n`;

// --- parsing (the client trusts nothing it didn't check) ---------------------

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const optStr = (v: unknown) => v === undefined || str(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

const CHANGE_KINDS = new Set(["added", "removed", "changed"]);
const CHANGE_WHAT = new Set(["component", "plane", "connection", "view"]);

export function parseEmbed(v: unknown): Embed | null {
  if (!isObj(v)) return null;
  switch (v.kind) {
    case "diagram":
      return str(v.title) && optStr(v.view) && isObj(v.svg) && str(v.svg.light) && str(v.svg.dark)
        ? { kind: "diagram", title: v.title, ...(str(v.view) ? { view: v.view } : {}), svg: { light: v.svg.light, dark: v.svg.dark } }
        : null;
    case "component":
      return str(v.path) && v.path !== "" && str(v.name) && optStr(v.type) && optStr(v.desc) && count(v.children) && count(v.connections)
        ? {
            kind: "component",
            path: v.path,
            name: v.name,
            ...(str(v.type) ? { type: v.type } : {}),
            ...(str(v.desc) ? { desc: v.desc } : {}),
            children: v.children,
            connections: v.connections,
          }
        : null;
    case "diff": {
      if (!str(v.summary) || !str(v.counts) || !Array.isArray(v.changes)) return null;
      const changes: DiffEmbed["changes"] = [];
      for (const c of v.changes) {
        if (!isObj(c) || !CHANGE_KINDS.has(c.kind as string) || !CHANGE_WHAT.has(c.what as string) || !str(c.label) || !optStr(c.path))
          return null;
        changes.push({
          kind: c.kind as DiffEmbed["changes"][number]["kind"],
          what: c.what as DiffEmbed["changes"][number]["what"],
          label: c.label,
          ...(str(c.path) ? { path: c.path } : {}),
        });
      }
      return { kind: "diff", summary: v.summary, counts: v.counts, changes };
    }
    default:
      return null;
  }
}

/** One NDJSON line → an event, or null if it isn't one we understand. */
export function parseEvent(line: string): AgentEvent | null {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObj(v)) return null;
  switch (v.type) {
    case "text":
      return str(v.delta) ? { type: "text", delta: v.delta } : null;
    case "tool":
      return str(v.id) && str(v.name) && str(v.label) && (v.status === "running" || v.status === "ok" || v.status === "error")
        ? { type: "tool", id: v.id, name: v.name, status: v.status, label: v.label }
        : null;
    case "embed": {
      const embed = parseEmbed(v.embed);
      return embed ? { type: "embed", embed } : null;
    }
    case "document":
      return str(v.source) ? { type: "document", source: v.source } : null;
    case "error":
      return str(v.message) ? { type: "error", message: v.message } : null;
    case "done":
      return { type: "done" };
    default:
      return null;
  }
}

/** Split a growing NDJSON buffer into complete events and the unfinished rest. */
export function drainEvents(buffer: string): { events: AgentEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: AgentEvent[] = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const e = parseEvent(line);
    if (e) events.push(e);
  }
  return { events, rest };
}

/** Limits the route enforces; the panel uses them to trim before sending. */
export const LIMITS = { messages: 40, messageChars: 8000 } as const;

/** Check a POST body; a string is the reason it's refused. */
export function parseAgentRequest(v: unknown): AgentRequest | string {
  if (!isObj(v)) return "Expected a JSON object body.";
  if (!str(v.workspaceId) || v.workspaceId === "") return 'Missing "workspaceId".';
  if (!str(v.documentId) || v.documentId === "") return 'Missing "documentId".';
  if (!Array.isArray(v.messages) || v.messages.length === 0) return 'Missing "messages".';
  if (v.messages.length > LIMITS.messages) return `At most ${LIMITS.messages} messages; start a new chat.`;
  const messages: ChatTurn[] = [];
  for (const m of v.messages) {
    if (!isObj(m) || (m.role !== "user" && m.role !== "assistant") || !str(m.text)) return "Each message needs a role and text.";
    if (m.text.length > LIMITS.messageChars) return `Messages are limited to ${LIMITS.messageChars} characters.`;
    if (m.text.trim() === "") continue;
    messages.push({ role: m.role, text: m.text });
  }
  if (messages.length === 0 || messages[0]!.role !== "user" || messages.at(-1)!.role !== "user")
    return "The conversation must start and end with a user message.";
  // The API wants alternating turns; merge any repeats (e.g. a stopped reply left empty).
  const merged: ChatTurn[] = [];
  for (const m of messages) {
    const last = merged.at(-1);
    if (last && last.role === m.role) last.text = `${last.text}\n\n${m.text}`;
    else merged.push({ ...m });
  }
  const c = isObj(v.context) ? v.context : {};
  const context = {
    ...(str(c.view) && c.view !== "" ? { view: c.view.slice(0, 200) } : {}),
    ...(str(c.selection) && c.selection !== "" ? { selection: c.selection.slice(0, 500) } : {}),
  };
  return { workspaceId: v.workspaceId, documentId: v.documentId, messages: merged, context };
}
