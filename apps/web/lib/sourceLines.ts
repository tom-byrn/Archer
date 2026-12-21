import type { ArchDoc, FlowNode, ModelNode, Span, ViewRef } from "@archer/lang";
import { keyEdge, keyGroup, keyNodes } from "./viewKeys";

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
 * What's selected in an open view (lib/viewKeys.ts): a flow's nodes, arrow or
 * group, or a data model's entity.
 */
export function viewItemLines(view: ViewRef, key: string): Set<number> {
  const out = new Set<number>();
  for (const span of viewItemSpans(view, key)) spanLines(span, out);
  return out;
}

function viewItemSpans(view: ViewRef, key: string): Span[] {
  const ids = keyNodes(key);
  if (view.kind === "entities")
    return (view.node as ModelNode).entities.filter((e) => ids.includes(e.id)).map((e) => e.span);
  const flow = view.node as FlowNode;
  const edge = keyEdge(key);
  if (edge !== undefined) return flow.edges[edge] ? [flow.edges[edge].span] : [];
  const group = keyGroup(key);
  if (group !== undefined) return flow.groups.filter((g) => g.id === group).map((g) => g.span);
  return flow.nodes.filter((n) => ids.includes(n.id)).map((n) => n.span);
}
