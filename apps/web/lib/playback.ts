import { flowNext, type FlowNode } from "@archer/lang";

/**
 * Playing a flow (spec §6.1), in the editor, the share page and the landing
 * sandbox alike. A walk is the nodes stepped through so far; where several
 * arrows lead on, the reader picks. Pure: the arrows a walk has been along.
 */

/** How long playback stays on a step. */
export const STEP_MS = 1500;

/** A flow playing: the nodes stepped through so far; the last is the current one. */
export interface FlowPlayback {
  id: string;
  path: string[];
  playing: boolean;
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
