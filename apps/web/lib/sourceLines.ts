import {
  parseAddressKey,
  stepAt,
  type ArchDoc,
  type FlowNode,
  type MachineNode,
  type ModelNode,
  type SequenceNode,
  type Span,
  type ViewRef,
} from "@archer/lang";

/**
 * Where things are in a document's source, as 0-based line numbers: what the
 * landing sandbox's code pane lights next to the diagram. Spans come from
 * the parser, so the doc must be parsed from the source being shown.
 */

/** Every line a span covers. */
export function spanLines(span: Span, into = new Set<number>()): Set<number> {
  for (let l = span.start.line; l <= span.end.line; l++) into.add(l - 1);
  return into;
}

/**
 * A view's block, plus what the layout block keeps for it (its placed nodes,
 * with the `view <id> {` and `}` around them).
 */
export function viewLines(doc: ArchDoc, view: ViewRef): Set<number> {
  const out = spanLines(view.node.span);
  const placed = doc.viewLayout.filter((e) => e.view === view.node.id);
  if (placed.length > 0) {
    const first = Math.min(...placed.map((e) => e.span.start.line));
    const last = Math.max(...placed.map((e) => e.span.end.line));
    for (let l = first - 1; l <= last + 1; l++) out.add(l - 1);
  }
  return out;
}

/**
 * What's selected in an open view: a sequence step (its address key), or a
 * node, state or entity (`n:<id>`) or an edge or transition (`e:<index>`) of
 * the other kinds.
 */
export function viewItemLines(view: ViewRef, key: string): Set<number> {
  const span = viewItemSpan(view, key);
  return span ? spanLines(span) : new Set();
}

function viewItemSpan(view: ViewRef, key: string): Span | undefined {
  if (view.kind === "sequence") return stepAt(view.node as SequenceNode, parseAddressKey(key))?.span;
  const id = key.slice(2);
  if (key.startsWith("n:")) {
    if (view.kind === "flow") return (view.node as FlowNode).nodes.find((n) => n.id === id)?.span;
    if (view.kind === "states") return (view.node as MachineNode).states.find((s) => s.id === id)?.span;
    return (view.node as ModelNode).entities.find((e) => e.id === id)?.span;
  }
  if (key.startsWith("e:")) {
    const i = Number(id);
    if (view.kind === "flow") return (view.node as FlowNode).edges[i]?.span;
    if (view.kind === "states") return (view.node as MachineNode).transitions[i]?.span;
  }
  return undefined;
}
