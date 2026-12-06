import {
  connectionKey,
  findComponent,
  pathToString,
  type ArchDoc,
  type ComponentNode,
  type ConnectionNode,
} from "@archer/lang";
import type { TraceDirection } from "./deepLink";

/**
 * Reach: what a component depends on and what depends on it. Downstream is
 * everything it reaches following the arrows, upstream everything that
 * reaches it. Pure: the editor and the share viewer light what it returns.
 */

/** What a trace found: component paths and connection keys (`connectionKey`). */
export interface Reach {
  /**
   * Every component reached, the one traced from included. Reaching a
   * component reaches everything nested in it.
   */
  components: Set<string>;
  /** The connections on the way. */
  connections: Set<string>;
}

/** A connection's ends as a trace may cross it: near end first. */
type Crossing = readonly [near: readonly string[], far: readonly string[]];

/** `->` runs source to target; `<->` and `--` run both ways. */
function crossings(c: ConnectionNode, direction: "up" | "down"): Crossing[] {
  const forward: Crossing = [c.source, c.target];
  const backward: Crossing = [c.target, c.source];
  if (c.arrow !== "->") return [forward, backward];
  return [direction === "down" ? forward : backward];
}

function walk(doc: ArchDoc, from: readonly string[], direction: "up" | "down"): Reach {
  const components = new Set<string>();
  /** The components that hold a reached one: a connection drawn from a box covers its parts. */
  const holders = new Set<string>();
  const connections = new Set<string>();

  const addTree = (path: string, node: ComponentNode) => {
    components.add(path);
    for (const child of node.children) addTree(`${path}.${child.id}`, child);
  };
  /** Reach a component and everything in it; false when it was already reached or isn't one. */
  const add = (path: readonly string[]): boolean => {
    const key = pathToString(path);
    const node = findComponent(doc, path);
    if (!node || components.has(key)) return false;
    addTree(key, node);
    for (let i = 1; i < path.length; i++) holders.add(path.slice(0, i).join("."));
    return true;
  };

  if (!add(from)) return { components, connections };
  // A connection continues the trace when its near end is reached (the
  // component itself or one of its parts) or holds something reached. Sets
  // only grow, so a cycle ends the loop instead of running it forever.
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of doc.connections) {
      for (const [near, far] of crossings(c, direction)) {
        const at = pathToString(near);
        if (!components.has(at) && !holders.has(at)) continue;
        if (!findComponent(doc, far)) continue;
        const key = connectionKey(c);
        if (!connections.has(key)) {
          connections.add(key);
          grew = true;
        }
        if (add(far)) grew = true;
      }
    }
  }
  return { components, connections };
}

/**
 * What the component at `path` reaches (`down`), what reaches it (`up`), or
 * both. Tracing from a component starts from it and everything nested in it.
 * Empty when `path` isn't a component.
 */
export function reach(doc: ArchDoc, path: string, direction: TraceDirection): Reach {
  const from = path.split(".");
  if (direction !== "both") return walk(doc, from, direction);
  const up = walk(doc, from, "up");
  const down = walk(doc, from, "down");
  return {
    components: new Set([...up.components, ...down.components]),
    connections: new Set([...up.connections, ...down.connections]),
  };
}

/**
 * The components a trace found beyond the one it started from, each counted
 * once: a component reached whole counts for itself, not for its parts.
 */
export function reachCount(r: Reach, from: string): number {
  let n = 0;
  for (const path of r.components) {
    if (path === from || path.startsWith(`${from}.`)) continue;
    const parent = path.slice(0, Math.max(0, path.lastIndexOf(".")));
    if (!r.components.has(parent)) n++;
  }
  return n;
}

/** What a canvas keeps lit for these components: each, and every component that holds one. */
export function withHolders(paths: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const path of paths) {
    const segs = path.split(".");
    for (let i = 1; i <= segs.length; i++) out.add(segs.slice(0, i).join("."));
  }
  return out;
}
