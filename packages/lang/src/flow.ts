import {
  pathToString,
  type ArchDoc,
  type ConnectionNode,
  type FlowArrow,
  type FlowEdgeDecl,
  type FlowNode,
  type FlowNodeDecl,
  type FlowNodeKind,
} from "./types";

/**
 * Flows (spec §6.1): helpers shared by the validator, the transforms, the
 * editor and the renderers. Nodes are addressed by id, arrows by their index
 * in the flow's `edges`.
 */

/** What each kind of node is called and is for: pickers, the inspector, docs. */
export const FLOW_NODE_INFO: Record<FlowNodeKind, { label: string; hint: string }> = {
  start: { label: "Start", hint: "What sets the flow off" },
  step: { label: "Step", hint: "Something a component does" },
  decision: { label: "Decision", hint: "A question: each arrow out is an answer" },
  state: { label: "State", hint: "Where things rest until something happens" },
  end: { label: "End", hint: "An outcome" },
  note: { label: "Note", hint: "A remark, tied to what it's about" },
};

export const FLOW_ARROW_INFO: Record<FlowArrow, { label: string; hint: string }> = {
  "->": { label: "Then", hint: "What happens next: a call, when it crosses to another component" },
  "-->": { label: "Reply", hint: "Back with an answer" },
  "~>": { label: "Async", hint: "Handed off without waiting: an event, a queued job" },
  "--": { label: "Tie", hint: "Tied to it, never followed" },
};

export const flowNodeOf = (flow: FlowNode, id: string | undefined): FlowNodeDecl | undefined =>
  id === undefined ? undefined : flow.nodes.find((n) => n.id === id);

/** What a node says on the canvas: its name, else "Start"/"End", else its id. */
export const flowNodeName = (n: FlowNodeDecl): string =>
  n.name ?? (n.node === "start" ? "Start" : n.node === "end" ? "End" : n.id);

/** An arrow a flow moves along: not a tie, and neither end a note. */
export function isWalkable(flow: FlowNode, e: FlowEdgeDecl): boolean {
  if (e.arrow === "--") return false;
  const from = flowNodeOf(flow, e.from);
  const to = flowNodeOf(flow, e.to);
  return !!from && !!to && from.node !== "note" && to.node !== "note";
}

/** The arrows a flow can leave `id` by, in the order written, with their indices. */
export function flowNext(flow: FlowNode, id: string): { edge: FlowEdgeDecl; index: number }[] {
  const out: { edge: FlowEdgeDecl; index: number }[] = [];
  flow.edges.forEach((edge, index) => {
    if (edge.from === id && isWalkable(flow, edge)) out.push({ edge, index });
  });
  return out;
}

/**
 * Where a flow begins: its `start` nodes; without one, the nodes nothing
 * leads to; without those (a loop), its first node. Notes never count.
 */
export function flowStarts(flow: FlowNode): string[] {
  const nodes = flow.nodes.filter((n) => n.node !== "note");
  const starts = nodes.filter((n) => n.node === "start");
  if (starts.length > 0) return starts.map((n) => n.id);
  const entered = new Set(flow.edges.filter((e) => isWalkable(flow, e) && e.from !== e.to).map((e) => e.to));
  const roots = nodes.filter((n) => !entered.has(n.id));
  if (roots.length > 0) return roots.map((n) => n.id);
  return nodes[0] ? [nodes[0].id] : [];
}

export const flowStart = (flow: FlowNode): string | undefined => flowStarts(flow)[0];

/**
 * Reading order: every node but the notes, each after everything that leads
 * to it (arrows that loop back aside) and otherwise as written. What the
 * outline lists and what steps are numbered by.
 */
export function flowOrder(flow: FlowNode): string[] {
  const ids = [...new Set(flow.nodes.filter((n) => n.node !== "note").map((n) => n.id))];
  const known = new Set(ids);
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of flow.edges)
    if (isWalkable(flow, e) && e.from !== e.to && known.has(e.from) && known.has(e.to)) out.get(e.from)!.push(e.to);
  // Arrows back to something already on the way are loops: they don't order anything.
  const back = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const to of out.get(id)!) {
      if (state.get(to) === 1) back.add(`${id}>${to}`);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, 2);
  };
  for (const id of flowStarts(flow)) if (!state.has(id)) visit(id);
  for (const id of ids) if (!state.has(id)) visit(id);
  const waiting = new Map(ids.map((id) => [id, 0]));
  for (const [from, tos] of out) for (const to of tos) if (!back.has(`${from}>${to}`)) waiting.set(to, waiting.get(to)! + 1);
  const order: string[] = [];
  const done = new Set<string>();
  const starts = new Set(flowStarts(flow));
  while (order.length < ids.length) {
    // Starts first, then whatever is ready, in the order written.
    const ready = ids.filter((id) => !done.has(id) && waiting.get(id) === 0);
    const pick = ready.find((id) => starts.has(id)) ?? ready[0] ?? ids.find((id) => !done.has(id))!;
    done.add(pick);
    order.push(pick);
    for (const to of out.get(pick)!) if (!back.has(`${pick}>${to}`)) waiting.set(to, waiting.get(to)! - 1);
  }
  return order;
}

/** Each node's number in reading order, from 1. Notes have none. */
export function flowNumbers(flow: FlowNode): Map<string, number> {
  return new Map(flowOrder(flow).map((id, i) => [id, i + 1]));
}

/** The components a flow's nodes are done by, in order of first appearance. */
export function flowActors(flow: FlowNode): string[][] {
  const seen = new Map<string, string[]>();
  for (const n of flow.nodes) if (n.actor && !seen.has(pathToString(n.actor))) seen.set(pathToString(n.actor), n.actor);
  return [...seen.values()];
}

/** One is the other, holds it, or is nested in it. */
const related = (a: string, b: string): boolean => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

/** An arrow that passes from one component to another, and the connection it travels on. */
export interface Handoff {
  from: string[];
  to: string[];
  /** Index into the document's connections; -1 when none joins the two. */
  connection: number;
  /** It runs against the connection's direction (a reply, or a `<->` the other way round). */
  reverse: boolean;
}

/**
 * The hand-off an arrow makes, or null when it makes none: its nodes are done
 * by the same component (or one inside the other), one has no component, or
 * it's a tie. A hand-off travels on a connection between the two components
 * (or between what they're in, or what's in them), either way round; the best
 * match is exact ends first, then the arrow's own direction and type.
 */
export function edgeHandoff(
  connections: readonly ConnectionNode[],
  flow: FlowNode,
  edge: Pick<FlowEdgeDecl, "from" | "to" | "arrow" | "type">,
): Handoff | null {
  if (edge.arrow === "--") return null;
  const from = flowNodeOf(flow, edge.from)?.actor;
  const to = flowNodeOf(flow, edge.to)?.actor;
  if (!from || !to) return null;
  const a = pathToString(from);
  const b = pathToString(to);
  if (related(a, b)) return null;
  // A reply travels back along the connection that carried the call.
  const [want, other] = edge.arrow === "-->" ? [b, a] : [a, b];
  let best = -1;
  let bestScore = -1;
  let bestReverse = false;
  connections.forEach((c, i) => {
    const s = pathToString(c.source);
    const t = pathToString(c.target);
    const along = related(s, a) && related(t, b);
    const against = related(s, b) && related(t, a);
    if (!along && !against) return;
    const exact = (along ? (s === a ? 2 : 0) + (t === b ? 2 : 0) : (s === b ? 2 : 0) + (t === a ? 2 : 0));
    const directed = c.arrow !== "->" || (related(s, want) && related(t, other)) ? 1.5 : 0;
    const typed = edge.type !== undefined && c.type === edge.type ? 1 : 0;
    const score = exact * 2 + directed + typed;
    if (score > bestScore) {
      best = i;
      bestScore = score;
      bestReverse = !along;
    }
  });
  return { from, to, connection: best, reverse: bestReverse };
}

/** Every arrow, flow by flow, that travels on the connection at `index`: what "In flows" lists. */
export function flowUses(doc: ArchDoc, index: number): { flow: FlowNode; edges: number[] }[] {
  const out: { flow: FlowNode; edges: number[] }[] = [];
  for (const flow of doc.flows) {
    const edges: number[] = [];
    flow.edges.forEach((e, i) => {
      if (edgeHandoff(doc.connections, flow, e)?.connection === index) edges.push(i);
    });
    if (edges.length > 0) out.push({ flow, edges });
  }
  return out;
}

/** The nodes a component (or anything nested in it) does, flow by flow: what "In flows" lists for it. */
export function flowsWith(doc: ArchDoc, path: readonly string[]): { flow: FlowNode; nodes: FlowNodeDecl[] }[] {
  const key = pathToString(path);
  const out: { flow: FlowNode; nodes: FlowNodeDecl[] }[] = [];
  for (const flow of doc.flows) {
    const nodes = flow.nodes.filter((n) => {
      if (!n.actor) return false;
      const k = pathToString(n.actor);
      return k === key || k.startsWith(`${key}.`);
    });
    if (nodes.length > 0) out.push({ flow, nodes });
  }
  return out;
}

/**
 * Rewrite every component path flows name, in place (a rename, a move).
 * `remap` returns null for a component that's gone: its nodes stay, done by
 * no component.
 */
export function remapFlowPaths(doc: ArchDoc, remap: (path: string[]) => string[] | null): void {
  for (const f of doc.flows)
    for (const n of f.nodes) {
      if (!n.actor) continue;
      const to = remap(n.actor);
      if (to) n.actor = to;
      else delete n.actor;
    }
}
