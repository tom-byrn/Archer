import {
  connectionKey,
  messageConnection,
  pathToString,
  sequenceMessages,
  sequenceParticipants,
  type ArchDoc,
  type FlowNode,
  type SequenceNode,
} from "@archer/lang";
import type { CanvasPlayback } from "@/components/ArchCanvas";

/**
 * Playing a view on the architecture canvas, in the editor and the landing
 * sandbox alike: a sequence message by message, or a flow node by node. Pure:
 * what the canvas lights for the step it's on.
 */

/** A sequence playing: which, and the index of the message it's on. */
export interface SequencePlayback {
  id: string;
  step: number;
  playing: boolean;
}

/** A flow playing: the nodes stepped through so far; the last is the current one. */
export interface FlowPlayback {
  id: string;
  path: string[];
  playing: boolean;
}

/** The step to draw: a sequence's message, or where a flow has got to. */
export type PlaybackStep =
  | { kind: "sequence"; sequence: SequenceNode; step: number }
  | { kind: "flow"; flow: FlowNode; path: readonly string[] };

/** Where a flow plays from: its start, else a node nothing leads to, else the first. */
export function flowStart(flow: FlowNode): string | undefined {
  return (
    flow.nodes.find((n) => n.node === "start") ??
    flow.nodes.find((n) => !flow.edges.some((e) => e.to === n.id)) ??
    flow.nodes[0]
  )?.id;
}

/** A flow's current node and the one before it: their lanes are what's lit. */
function flowLanes(flow: FlowNode, path: readonly string[]) {
  const laneOf = (id: string | undefined) => flow.nodes.find((n) => n.id === id)?.lane;
  return { now: laneOf(path[path.length - 1]), before: laneOf(path[path.length - 2]) };
}

/**
 * What the canvas shows for the current step: who sends, who receives, and
 * the connection (key) it travels on, with `reverse` when it runs against the
 * connection's direction (a reply). The token changes on every step so the
 * connection refills.
 */
export function playbackMotion(doc: ArchDoc, play: PlaybackStep): CanvasPlayback | null {
  let from: string[] | undefined;
  let to: string[] | undefined;
  let token: string;
  let i = -1;
  if (play.kind === "flow") {
    // Control crossing from one lane to another goes along their connection, if there is one.
    ({ before: from, now: to } = flowLanes(play.flow, play.path));
    token = `flow:${play.flow.id}:${play.path.length}`;
    if (!to) return null;
    if (!from) from = to;
    else if (pathToString(from) !== pathToString(to))
      i = messageConnection(doc.connections, { from, to, arrow: "->" });
  } else {
    const m = sequenceMessages(play.sequence)[play.step];
    if (!m) return null;
    ({ from, to } = m.step);
    token = `seq:${play.sequence.id}:${play.step}`;
    i = messageConnection(doc.connections, m.step);
  }
  const c = i >= 0 ? doc.connections[i]! : undefined;
  return {
    token,
    from: pathToString(from),
    to: pathToString(to),
    edge: c ? connectionKey(c) : null,
    reverse: c ? pathToString(c.source) !== pathToString(from) : false,
  };
}

/** While playing: the participants and everything they sit in, so the rest fades. */
export function playbackSpotlight(play: PlaybackStep): Set<string> {
  let paths: string[][];
  if (play.kind === "flow") {
    const { now, before } = flowLanes(play.flow, play.path);
    paths = [now, before].filter((p): p is string[] => p !== undefined);
  } else paths = sequenceParticipants(play.sequence);
  const out = new Set<string>();
  for (const p of paths) for (let i = 1; i <= p.length; i++) out.add(p.slice(0, i).join("."));
  return out;
}
