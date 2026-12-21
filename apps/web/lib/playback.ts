import {
  connectionKey,
  edgeHandoff,
  flowNext,
  flowNodeOf,
  pathToString,
  type ArchDoc,
  type FlowNode,
} from "@archer/lang";
import type { CanvasPlayback } from "@/components/ArchCanvas";
import { withHolders } from "./reach";

/**
 * Playing a flow (spec §6.1), in the editor, the share page and the landing
 * sandbox alike. A walk is the nodes stepped through so far; where several
 * arrows lead on, the reader picks. Pure: what follows a walk, and what the
 * architecture canvas lights for the step it's on.
 */

/** How long playback stays on a step. */
export const STEP_MS = 1500;

/** A flow playing: the nodes stepped through so far; the last is the current one. */
export interface FlowPlayback {
  id: string;
  path: string[];
  playing: boolean;
}

/** The step to draw: where a flow has got to. */
export interface PlaybackStep {
  flow: FlowNode;
  path: readonly string[];
}

/** The arrow walked from one node to the next: its index in the flow's arrows, or -1. */
export function walkEdge(flow: FlowNode, from: string | undefined, to: string | undefined): number {
  if (from === undefined || to === undefined) return -1;
  return flowNext(flow, from).find((x) => x.edge.to === to)?.index ?? -1;
}

/** Every arrow a walk has been along, in order. */
export function walkEdges(flow: FlowNode, path: readonly string[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < path.length; i++) {
    const index = walkEdge(flow, path[i - 1], path[i]);
    if (index >= 0) out.push(index);
  }
  return out;
}

/** What a way on is called: the arrow's label, else where it leads. */
export function choiceLabel(flow: FlowNode, next: { edge: { to: string; label?: string } }): string {
  const to = flowNodeOf(flow, next.edge.to);
  const name = to?.name ?? (to?.node === "end" ? "End" : next.edge.to);
  return next.edge.label ? `${next.edge.label} → ${name}` : name;
}

/**
 * What the architecture canvas shows for the current step: the component
 * that did the last node, the one doing this node, and the connection (key)
 * the hand-off between them travels on, with `reverse` when it runs against
 * the connection's direction (a reply). The token changes on every step so
 * the connection refills.
 */
export function playbackMotion(doc: ArchDoc, play: PlaybackStep): CanvasPlayback | null {
  const { flow, path } = play;
  const now = flowNodeOf(flow, path[path.length - 1]);
  const before = flowNodeOf(flow, path[path.length - 2]);
  const to = now?.actor;
  if (!to) return null;
  const from = before?.actor ?? to;
  const index = walkEdge(flow, before?.id, now.id);
  const handoff = index >= 0 ? edgeHandoff(doc.connections, flow, flow.edges[index]!) : null;
  const c = handoff && handoff.connection >= 0 ? doc.connections[handoff.connection] : undefined;
  return {
    token: `flow:${flow.id}:${path.length}`,
    from: pathToString(from),
    to: pathToString(to),
    edge: c ? connectionKey(c) : null,
    reverse: c ? handoff!.reverse : false,
  };
}

/** While playing: the two components and everything they sit in, so the rest fades. */
export function playbackSpotlight(play: PlaybackStep): Set<string> {
  const { flow, path } = play;
  const paths = [flowNodeOf(flow, path[path.length - 1])?.actor, flowNodeOf(flow, path[path.length - 2])?.actor];
  return withHolders(paths.filter((p): p is string[] => p !== undefined).map(pathToString));
}
