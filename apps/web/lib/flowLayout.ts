import { flowStarts, type FlowNode, type FlowNodeDecl, type FlowArrow } from "@archer/lang";
import { separateBends, type Bend, type EdgeRoute, type Side } from "./edgeRoute";
import { textWidth, VIEW_CELL, type Box, type Placed } from "./graphLayout";

/**
 * Geometry of a flow (spec §6.1): where its nodes and groups sit and how its
 * arrows run. Pure, so the canvas (`FlowCanvas`), the SVG renderer
 * (`viewSvg`) and the tests agree on every pixel.
 *
 * A flow reads top to bottom. Without placed positions it is arranged as a
 * spine: each node's first arrow carries straight on below it and its other
 * arrows branch off to the right, so the path written first reads down the
 * page and the alternatives sit beside it. A loop back or a returning reply
 * is turned around first, so where the flow starts stays on top. Arrows are
 * right-angled with rounded corners and go round the boxes in their way.
 */

export const FLOW_CELL = VIEW_CELL;
const snap = (v: number) => Math.ceil(v / FLOW_CELL) * FLOW_CELL;

/** Padding of a group's region around its members: left, top (its title), right, bottom. */
export const GROUP_PAD = { l: 20, t: 40, r: 20, b: 20 };
/** A decision's pointed ends reach this far in from its box. */
export const DECISION_TIP = 18;

const NOTE_W = 200;
const NOTE_CHARS = 30;

/** A note's text, wrapped to its width. */
export function noteLines(n: FlowNodeDecl): string[] {
  const text = [n.name, n.desc].filter((s): s is string => !!s).join(" · ") || "Note";
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line !== "" && line.length + 1 + word.length > NOTE_CHARS) {
      out.push(line);
      line = word;
    } else line = line === "" ? word : `${line} ${word}`;
  }
  if (line !== "") out.push(line);
  return out;
}

/** What a node shows as its title. */
export const flowLabel = (n: FlowNodeDecl): string =>
  n.name ?? (n.node === "start" ? "Start" : n.node === "end" ? "End" : n.id);

/** A node's footprint, px: multiples of the grid cell, fixed per kind so flows line up. */
export function flowNodeSize(n: FlowNodeDecl): { w: number; h: number } {
  switch (n.node) {
    case "start":
    case "end":
      // In steps of two cells, so its middle lands on the grid under a step's.
      return { w: Math.ceil(Math.max(120, Math.min(280, textWidth(flowLabel(n), 13) + 64)) / (FLOW_CELL * 2)) * FLOW_CELL * 2, h: 40 };
    case "state":
      return { w: 200, h: 60 };
    case "decision":
      return { w: 240, h: 80 };
    case "note":
      return { w: NOTE_W, h: snap(Math.max(60, 26 + noteLines(n).length * 18)) };
    default:
      return { w: 240, h: n.desc ? 100 : 80 };
  }
}

export interface FlowGroupBox {
  id: string;
  name?: string;
  box: Box;
}

export interface FlowLayout {
  /** Each node's box, absolute px. */
  boxes: Map<string, Box>;
  /** Each group that has members: the region around them. */
  groups: FlowGroupBox[];
}

/** The regions around each group's members, wherever those are now. */
export function groupBoxes(flow: FlowNode, boxes: ReadonlyMap<string, Box>): FlowGroupBox[] {
  return flow.groups.flatMap((g) => {
    const members = flow.nodes.filter((n) => n.group === g.id).flatMap((n) => boxes.get(n.id) ?? []);
    if (members.length === 0) return [];
    const x1 = Math.min(...members.map((b) => b.x)) - GROUP_PAD.l;
    const y1 = Math.min(...members.map((b) => b.y)) - GROUP_PAD.t;
    const x2 = Math.max(...members.map((b) => b.x + b.w)) + GROUP_PAD.r;
    const y2 = Math.max(...members.map((b) => b.y + b.h)) + GROUP_PAD.b;
    return [{ id: g.id, ...(g.name !== undefined ? { name: g.name } : {}), box: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } }];
  });
}

/** The arrows that order the flow, every one pointing down it: ties aside, loops back turned around. */
function forwardEdges(flow: FlowNode): { from: string; to: string }[] {
  const ids = new Set(flow.nodes.filter((n) => n.node !== "note").map((n) => n.id));
  const edges = flow.edges.filter((e) => e.arrow !== "--" && ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  // A reply that returns to where the flow has been (its caller) points back
  // up the flow; one that carries on to something new reads forward like any
  // other arrow. Walking replies last tells the two apart.
  const out = new Map<string, string[]>();
  for (const reply of [false, true])
    for (const e of edges) {
      if ((e.arrow === "-->") !== reply) continue;
      out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
    }
  const back = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const to of out.get(id) ?? []) {
      if (state.get(to) === 1) back.add(`${id}>${to}`);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, 2);
  };
  for (const id of [...flowStarts(flow), ...ids]) if (!state.has(id)) visit(id);
  const seen = new Set<string>();
  const result: { from: string; to: string }[] = [];
  for (const e of edges) {
    const [from, to] = back.has(`${e.from}>${e.to}`) ? [e.to, e.from] : [e.from, e.to];
    if (seen.has(`${from}>${to}`)) continue;
    seen.add(`${from}>${to}`);
    result.push({ from, to });
  }
  return result;
}

/** Between one step and the next below it: room for an arrow and its chip. */
const RANK_GAP = 60;
/** Between a branch and the one beside it. */
const BRANCH_GAP = 60;
/** Between a node and the note tied to it. */
const NOTE_GAP = 40;

/** How far a subtree reaches left and right of its root's middle, rank by rank. */
type Contour = Map<number, [number, number]>;

function autoBoxes(flow: FlowNode, sizes: Map<string, { w: number; h: number }>): Map<string, Box> {
  const nodes = flow.nodes.filter((n) => n.node !== "note");
  const ids = nodes.map((n) => n.id);
  const edges = forwardEdges(flow);
  const outs = new Map<string, string[]>(ids.map((id) => [id, []]));
  const ins = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) {
    outs.get(e.from)!.push(e.to);
    ins.get(e.to)!.push(e.from);
  }

  // Rank: one below the lowest thing that leads here.
  const rank = new Map<string, number>();
  const rankOf = (id: string): number => {
    const known = rank.get(id);
    if (known !== undefined) return known;
    rank.set(id, 0);
    const r = Math.max(-1, ...ins.get(id)!.map(rankOf)) + 1;
    rank.set(id, r);
    return r;
  };
  ids.forEach(rankOf);

  // Each node hangs under one of the nodes that lead to it: the one it is the
  // first arrow of (it carries on that node's spine), else the lowest, so the
  // arrow between them is short.
  const parent = new Map<string, string>();
  for (const id of ids) {
    const from = ins.get(id)!;
    if (from.length === 0) continue;
    const spine = from.filter((p) => outs.get(p)![0] === id);
    const pool = spine.length > 0 ? spine : from;
    parent.set(id, pool.reduce((a, b) => (rank.get(b)! > rank.get(a)! ? b : a)));
  }
  const children = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const id of ids) {
    const p = parent.get(id);
    if (p !== undefined) children.get(p)!.push(id);
  }
  for (const [p, list] of children) list.sort((a, b) => outs.get(p)!.indexOf(a) - outs.get(p)!.indexOf(b));

  // Notes sit beside what they are tied to, on its right.
  const notesOf = new Map<string, FlowNodeDecl[]>();
  const loose: FlowNodeDecl[] = [];
  for (const n of flow.nodes) {
    if (n.node !== "note") continue;
    const tie = flow.edges.find((e) => (e.from === n.id && rank.has(e.to)) || (e.to === n.id && rank.has(e.from)));
    const host = tie ? (tie.from === n.id ? tie.to : tie.from) : undefined;
    if (host === undefined) loose.push(n);
    else notesOf.set(host, [...(notesOf.get(host) ?? []), n]);
  }

  // Where each node's middle is, relative to its parent's, and the room its subtree takes.
  const offset = new Map<string, number>();
  const shape = (id: string): Contour => {
    const size = sizes.get(id)!;
    const r = rank.get(id)!;
    const notes = (notesOf.get(id) ?? []).reduce((sum, n) => sum + NOTE_GAP + sizes.get(n.id)!.w, 0);
    const contour: Contour = new Map([[r, [size.w / 2, size.w / 2 + notes]]]);
    let first = true;
    for (const child of children.get(id)!) {
      const sub = shape(child);
      // The arrow down to a child further below needs its own clear run.
      for (let k = r + 1; k < rank.get(child)!; k++) if (!sub.has(k)) sub.set(k, [10, 10]);
      let at = 0;
      if (!first) for (const [k, [l]] of sub) if (contour.has(k)) at = Math.max(at, contour.get(k)![1] + BRANCH_GAP + l);
      at = Math.ceil(at / FLOW_CELL) * FLOW_CELL;
      offset.set(child, at);
      for (const [k, [l, rt]] of sub) {
        const mine = contour.get(k);
        contour.set(k, mine ? [Math.max(mine[0], l - at), Math.max(mine[1], rt + at)] : [l - at, rt + at]);
      }
      first = false;
    }
    return contour;
  };

  const centre = new Map<string, number>();
  const place = (id: string, x: number) => {
    centre.set(id, x);
    for (const child of children.get(id)!) place(child, x + offset.get(child)!);
  };
  let right = 0;
  let firstRoot = true;
  for (const id of ids) {
    if (parent.has(id)) continue;
    const contour = shape(id);
    const left = Math.max(...[...contour.values()].map(([l]) => l));
    const x = Math.ceil((firstRoot ? left : right + BRANCH_GAP + left) / FLOW_CELL) * FLOW_CELL;
    place(id, x);
    right = x + Math.max(...[...contour.values()].map(([, r]) => r));
    firstRoot = false;
  }

  // Rows: as tall as their tallest node. A group's title needs room above its first row.
  const rows: number[] = [];
  for (const id of ids) rows[rank.get(id)!] = Math.max(rows[rank.get(id)!] ?? 0, sizes.get(id)!.h);
  const groupTop = new Map<string, number>();
  for (const n of nodes) if (n.group !== undefined) groupTop.set(n.group, Math.min(groupTop.get(n.group) ?? Infinity, rank.get(n.id)!));
  const titled = new Set(groupTop.values());
  const top: number[] = [];
  let y = 0;
  rows.forEach((h, r) => {
    // Below the chip of the arrow coming in.
    if (titled.has(r)) y += r === 0 ? GROUP_PAD.t : GROUP_PAD.t + 20;
    top[r] = y;
    y += h + RANK_GAP;
  });

  const boxes = new Map<string, Box>();
  for (const id of ids) {
    const size = sizes.get(id)!;
    const r = rank.get(id)!;
    const x = Math.round((centre.get(id)! - size.w / 2) / FLOW_CELL) * FLOW_CELL;
    boxes.set(id, { x, y: top[r]! + Math.round((rows[r]! - size.h) / 2 / FLOW_CELL) * FLOW_CELL, ...size });
  }
  for (const [host, notes] of notesOf) {
    const b = boxes.get(host)!;
    let x = b.x + b.w + NOTE_GAP;
    for (const n of notes) {
      boxes.set(n.id, { x, y: b.y, ...sizes.get(n.id)! });
      x += sizes.get(n.id)!.w + NOTE_GAP;
    }
  }
  clearGroups(flow, boxes, children);
  // Notes tied to nothing: a column to the right of everything.
  const all = [...boxes.values()];
  let noteY = 0;
  const noteX = all.length > 0 ? Math.max(...all.map((b) => b.x + b.w)) + BRANCH_GAP : 0;
  for (const n of loose) {
    boxes.set(n.id, { x: noteX, y: noteY, ...sizes.get(n.id)! });
    noteY += sizes.get(n.id)!.h + 20;
  }
  return boxes;
}

/**
 * A group's region holds its members only: anything else that landed inside
 * moves out to its right, taking what hangs under it along.
 */
function clearGroups(flow: FlowNode, boxes: Map<string, Box>, children: ReadonlyMap<string, string[]>): void {
  const groupOf = new Map(flow.nodes.map((n) => [n.id, n.group]));
  const notes = new Map<string, string[]>();
  for (const e of flow.edges) {
    if (e.arrow !== "--") continue;
    for (const [note, host] of [[e.from, e.to], [e.to, e.from]] as const)
      if (!children.has(note) && children.has(host)) notes.set(host, [...(notes.get(host) ?? []), note]);
  }
  const shift = (id: string, dx: number, seen = new Set<string>()) => {
    if (seen.has(id)) return;
    seen.add(id);
    const b = boxes.get(id);
    if (b) boxes.set(id, { ...b, x: b.x + dx });
    for (const c of [...(children.get(id) ?? []), ...(notes.get(id) ?? [])]) shift(c, dx, seen);
  };
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    for (const g of groupBoxes(flow, boxes)) {
      for (const [id, b] of boxes) {
        if (groupOf.get(id) === g.id || !overlaps(b, g.box, FLOW_CELL)) continue;
        // Members hanging under it stay where they are: only what is outside the group moves.
        const dx = Math.ceil((g.box.x + g.box.w + FLOW_CELL * 2 - b.x) / FLOW_CELL) * FLOW_CELL;
        const only = new Set(flow.nodes.filter((n) => n.group === g.id).map((n) => n.id));
        shift(id, dx, only);
        moved = true;
      }
    }
    if (!moved) break;
  }
}

const overlaps = (a: Box, b: Box, pad = 0) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/**
 * Where a flow's nodes go. Placed nodes (`at` in the layout block: top-left,
 * in cells) stay put; with none placed the whole flow is arranged; a node
 * added to a placed flow goes beside what leads to it.
 */
export function layoutFlow(flow: FlowNode, placed: Placed = new Map()): FlowLayout {
  const sizes = new Map(flow.nodes.map((n) => [n.id, flowNodeSize(n)]));
  if (!flow.nodes.some((n) => placed.has(n.id))) {
    const boxes = autoBoxes(flow, sizes);
    return { boxes, groups: groupBoxes(flow, boxes) };
  }
  const boxes = new Map<string, Box>();
  for (const n of flow.nodes) {
    const at = placed.get(n.id);
    if (at) boxes.set(n.id, { x: at[0] * FLOW_CELL, y: at[1] * FLOW_CELL, ...sizes.get(n.id)! });
  }
  const centred = (b: Box, w: number) => b.x + Math.round((b.w - w) / 2 / FLOW_CELL) * FLOW_CELL;
  for (const n of flow.nodes) {
    if (boxes.has(n.id)) continue;
    const s = sizes.get(n.id)!;
    const before = flow.edges.find((e) => e.to === n.id && e.from !== n.id && boxes.has(e.from));
    const after = flow.edges.find((e) => e.from === n.id && e.to !== n.id && boxes.has(e.to));
    let box: Box;
    if (before) {
      const b = boxes.get(before.from)!;
      box = { x: centred(b, s.w), y: b.y + b.h + RANK_GAP, ...s };
    } else if (after) {
      const b = boxes.get(after.to)!;
      box = { x: centred(b, s.w), y: b.y - RANK_GAP - s.h, ...s };
    } else {
      const all = [...boxes.values()];
      box = { x: Math.max(...all.map((b) => b.x + b.w)) + 60, y: Math.min(...all.map((b) => b.y)), ...s };
    }
    // Beside whatever already stands there.
    for (let i = 0; i < 400 && [...boxes.values()].some((b) => overlaps(box, b, FLOW_CELL)); i++) box.x += FLOW_CELL;
    boxes.set(n.id, box);
  }
  return { boxes, groups: groupBoxes(flow, boxes) };
}

/* ---------------------------------------------------------------- Arrows */

type Pt = [number, number];

export interface FlowChip {
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

export interface FlowRoute {
  /** The arrow's index in `flow.edges`. */
  index: number;
  arrow: FlowArrow;
  /** The line, corners rounded. */
  d: string;
  /** Its corner points, for hit-testing and bounds. */
  points: Pt[];
  /** The arrowhead's three points (tip first), or null for a tie. */
  head: [Pt, Pt, Pt] | null;
  /** Its label chip, when it has a type or a label. */
  chip: FlowChip | null;
  /** The sides it leaves and enters by. */
  from: Side;
  to: Side;
}

export const FLOW_CHIP_H = 20;
/** Text of an arrow's chip: its type and label. */
export const flowChipText = (e: { type?: string; label?: string }): string =>
  [e.type, e.label].filter((s): s is string => !!s).join(" · ");
const chipW = (text: string, arrow: FlowArrow) => Math.round(textWidth(text, 11) + 18 + (arrow === "~>" ? 14 : 0));

interface Cand {
  pts: Pt[];
  from: Side;
  to: Side;
  /** A three-piece route keeps its bend for `separateBends`. */
  bend?: { horizontal: boolean; mid: number };
  cost: number;
}

const CLEAR = 24;
const PAD = 8;
/** How far a side's arrows can move from its middle. */
const SPREAD = 26;

function segHits(a: Pt, b: Pt, r: Box, pad = PAD): boolean {
  const x1 = Math.min(a[0], b[0]);
  const x2 = Math.max(a[0], b[0]);
  const y1 = Math.min(a[1], b[1]);
  const y2 = Math.max(a[1], b[1]);
  return x2 > r.x - pad && x1 < r.x + r.w + pad && y2 > r.y - pad && y1 < r.y + r.h + pad;
}

const length = (pts: Pt[]) =>
  pts.slice(1).reduce((sum, p, i) => sum + Math.abs(p[0] - pts[i]![0]) + Math.abs(p[1] - pts[i]![1]), 0);

function candidates(s: Box, t: Box, others: Box[], regions: Box[] = []): Cand[] {
  const sc: Pt = [s.x + s.w / 2, s.y + s.h / 2];
  const tc: Pt = [t.x + t.w / 2, t.y + t.h / 2];
  const out: Omit<Cand, "cost">[] = [];
  const hvh = (from: Side, to: Side, x1: number, x2: number) => {
    for (const mid of new Set([Math.round((x1 + x2) / 2), x1 + Math.sign(x2 - x1) * 20, x2 - Math.sign(x2 - x1) * 20]))
      out.push({ pts: [[x1, sc[1]], [mid, sc[1]], [mid, tc[1]], [x2, tc[1]]], from, to, bend: { horizontal: true, mid } });
  };
  const vhv = (from: Side, to: Side, y1: number, y2: number) => {
    for (const mid of new Set([Math.round((y1 + y2) / 2), y1 + Math.sign(y2 - y1) * 20, y2 - Math.sign(y2 - y1) * 20]))
      out.push({ pts: [[sc[0], y1], [sc[0], mid], [tc[0], mid], [tc[0], y2]], from, to, bend: { horizontal: false, mid } });
  };
  if (t.x >= s.x + s.w + CLEAR) hvh("r", "l", s.x + s.w, t.x);
  if (t.x + t.w <= s.x - CLEAR) hvh("l", "r", s.x, t.x + t.w);
  if (t.y >= s.y + s.h + CLEAR) vhv("b", "t", s.y + s.h, t.y);
  if (t.y + t.h <= s.y - CLEAR) vhv("t", "b", s.y, t.y + t.h);
  // An L: along, then into the top or bottom; or down, then into a side.
  const sideX: Side | null = tc[0] > s.x + s.w + 12 ? "r" : tc[0] < s.x - 12 ? "l" : null;
  const endY: Side | null = sc[1] < t.y - 12 ? "t" : sc[1] > t.y + t.h + 12 ? "b" : null;
  if (sideX && endY)
    out.push({ pts: [[sideX === "r" ? s.x + s.w : s.x, sc[1]], [tc[0], sc[1]], [tc[0], endY === "t" ? t.y : t.y + t.h]], from: sideX, to: endY });
  const sideY: Side | null = tc[1] > s.y + s.h + 12 ? "b" : tc[1] < s.y - 12 ? "t" : null;
  const endX: Side | null = sc[0] < t.x - 12 ? "l" : sc[0] > t.x + t.w + 12 ? "r" : null;
  if (sideY && endX)
    out.push({ pts: [[sc[0], sideY === "b" ? s.y + s.h : s.y], [sc[0], tc[1]], [endX === "l" ? t.x : t.x + t.w, tc[1]]], from: sideY, to: endX });
  // A U: under both, or over both, clear of whatever lies between.
  for (const below of [true, false]) {
    let y = below ? Math.max(s.y + s.h, t.y + t.h) + CLEAR : Math.min(s.y, t.y) - CLEAR;
    for (let i = 0; i < 8; i++) {
      const hit = others.find((o) => segHits([sc[0], y], [tc[0], y], o));
      if (!hit) break;
      y = below ? hit.y + hit.h + CLEAR : hit.y - CLEAR;
    }
    out.push({
      pts: [[sc[0], below ? s.y + s.h : s.y], [sc[0], y], [tc[0], y], [tc[0], below ? t.y + t.h : t.y]],
      from: below ? "b" : "t",
      to: below ? "b" : "t",
    });
  }
  // Or round the side of both: how an arrow gets past what stands between
  // two nodes of one column. It keeps out of the groups it has no part in.
  const avoid = [...others, ...regions];
  for (const right of [true, false]) {
    let x = right ? Math.max(s.x + s.w, t.x + t.w) + CLEAR : Math.min(s.x, t.x) - CLEAR;
    for (let i = 0; i < 8; i++) {
      const hit = avoid.find((o) => segHits([x, sc[1]], [x, tc[1]], o));
      if (!hit) break;
      x = right ? hit.x + hit.w + CLEAR : hit.x - CLEAR;
    }
    out.push({
      pts: [[right ? s.x + s.w : s.x, sc[1]], [x, sc[1]], [x, tc[1]], [right ? t.x + t.w : t.x, tc[1]]],
      from: right ? "r" : "l",
      to: right ? "r" : "l",
    });
  }
  return out.map((c) => {
    let hits = 0;
    // The first and last pieces move when a side's arrows are spread along
    // it, so they keep further clear than the middle does.
    const last = c.pts.length - 2;
    for (const o of others)
      if (c.pts.slice(1).some((p, i) => segHits(c.pts[i]!, p, o, i === 0 || i === last ? SPREAD : PAD))) hits++;
    const u = c.from === c.to ? 60 : 0;
    const bends = c.pts.length - 2;
    return { ...c, cost: hits * 1000 + length(c.pts) + bends * 24 + u };
  });
}

/** How far a side's outline is in from the box, `off` px from the side's middle. */
function inset(n: FlowNodeDecl, b: Box, side: Side, off: number): number {
  if (side === "t" || side === "b") {
    // The slanted ends of a decision and the round ends of a pill start near the corners.
    const fromEnd = b.w / 2 - Math.abs(off);
    if (n.node === "decision") return fromEnd >= DECISION_TIP ? 0 : ((DECISION_TIP - fromEnd) / DECISION_TIP) * (b.h / 2);
    return 0;
  }
  const half = b.h / 2;
  const dy = Math.min(Math.abs(off), half);
  if (n.node === "decision") return (dy / half) * DECISION_TIP;
  if (n.node === "state" || n.node === "start" || n.node === "end") return half - Math.sqrt(half * half - dy * dy);
  return 0;
}

function rounded(pts: Pt[], radius = 8): string {
  if (pts.length < 2) return "";
  let d = `M${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!;
    const [cx, cy] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    const r = Math.min(radius, (Math.abs(cx - px) + Math.abs(cy - py)) / 2, (Math.abs(nx - cx) + Math.abs(ny - cy)) / 2);
    const ax = cx - Math.sign(cx - px) * r;
    const ay = cy - Math.sign(cy - py) * r;
    const bx = cx + Math.sign(nx - cx) * r;
    const by = cy + Math.sign(ny - cy) * r;
    d += ` L${ax} ${ay} Q${cx} ${cy} ${bx} ${by}`;
  }
  const last = pts[pts.length - 1]!;
  return `${d} L${last[0]} ${last[1]}`;
}

/** Drop points that repeat or sit on a straight run. */
function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const a = out[out.length - 1];
    if (a && a[0] === p[0] && a[1] === p[1]) continue;
    const b = out[out.length - 2];
    if (a && b && ((b[0] === a[0] && a[0] === p[0]) || (b[1] === a[1] && a[1] === p[1]))) out.pop();
    out.push(p);
  }
  return out;
}

const HEAD = 9;
const HEAD_HALF = 4.5;

function headAt(tip: Pt, from: Pt): [Pt, Pt, Pt] {
  const dx = Math.sign(tip[0] - from[0]);
  const dy = Math.sign(tip[1] - from[1]);
  if (dx !== 0) return [tip, [tip[0] - dx * HEAD, tip[1] - HEAD_HALF], [tip[0] - dx * HEAD, tip[1] + HEAD_HALF]];
  return [tip, [tip[0] - HEAD_HALF, tip[1] - (dy || 1) * HEAD], [tip[0] + HEAD_HALF, tip[1] - (dy || 1) * HEAD]];
}

/** The point `f` (0–1) of the way along a polyline. */
function along(pts: Pt[], f: number): Pt {
  let left = length(pts) * f;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    if (left <= len && len > 0) return [a[0] + ((b[0] - a[0]) * left) / len, a[1] + ((b[1] - a[1]) * left) / len];
    left -= len;
  }
  return pts[pts.length - 1]!;
}

/**
 * Route every arrow between the boxes as they are now (mid-drag included).
 * Arrows sharing a side of a node are spread along it, in the order of where
 * they go, so they never run on top of each other.
 */
export function routeFlow(flow: FlowNode, boxes: ReadonlyMap<string, Box>): FlowRoute[] {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const all = [...boxes.entries()];
  interface Routed {
    index: number;
    cand: Cand;
    s: Box;
    t: Box;
    loop: boolean;
  }
  const routed: Routed[] = [];
  const regions = groupBoxes(flow, boxes);
  flow.edges.forEach((e, index) => {
    const s = boxes.get(e.from);
    const t = boxes.get(e.to);
    if (!s || !t) return;
    if (e.from === e.to) {
      // A loop on itself: out of the top, round, and back in at the right.
      const x = s.x + s.w - 40;
      routed.push({
        index,
        s,
        t,
        loop: true,
        cand: { pts: [[x, s.y], [x, s.y - 28], [s.x + s.w + 28, s.y - 28], [s.x + s.w + 28, s.y + 20], [s.x + s.w, s.y + 20]], from: "t", to: "r", cost: 0 },
      });
      return;
    }
    const others = all.filter(([id]) => id !== e.from && id !== e.to).map(([, b]) => b);
    const inside = new Set([byId.get(e.from)?.group, byId.get(e.to)?.group]);
    const cands = candidates(s, t, others, regions.filter((g) => !inside.has(g.id)).map((g) => g.box));
    // A tie is a tether: the shortest way wins, whatever it crosses least.
    const best = cands.reduce((a, b) => (b.cost < a.cost ? b : a));
    routed.push({ index, s, t, loop: false, cand: { ...best, pts: best.pts.map((p) => [...p] as Pt) } });
  });

  // Bends that landed in one channel get a track each.
  const bends: { r: Routed; bend: Bend }[] = [];
  for (const r of routed) {
    if (!r.cand.bend) continue;
    const e = flow.edges[r.index]!;
    const route: EdgeRoute = { from: r.cand.from, to: r.cand.to, horizontal: r.cand.bend.horizontal, mid: r.cand.bend.mid };
    const across = (b: Box) => (route.horizontal ? b.y + b.h / 2 : b.x + b.w / 2);
    const forward = route.from === "r" || route.from === "b";
    bends.push({
      r,
      bend: {
        route,
        near: forward ? across(r.s) : across(r.t),
        far: forward ? across(r.t) : across(r.s),
        handles: [`${e.from}:${route.from}`, `${e.to}:${route.to}`],
      },
    });
  }
  separateBends(bends.map((b) => b.bend));
  for (const { r, bend } of bends) {
    const mid = bend.route.mid;
    if (bend.route.horizontal) r.cand.pts[1]![0] = r.cand.pts[2]![0] = mid;
    else r.cand.pts[1]![1] = r.cand.pts[2]![1] = mid;
  }

  // Ports: spread the arrows on each side of each node.
  interface Port {
    r: Routed;
    end: "from" | "to";
    other: number;
  }
  const ports = new Map<string, Port[]>();
  for (const r of routed) {
    if (r.loop) continue;
    const e = flow.edges[r.index]!;
    for (const end of ["from", "to"] as const) {
      const side = end === "from" ? r.cand.from : r.cand.to;
      const far = end === "from" ? r.t : r.s;
      const key = `${end === "from" ? e.from : e.to}:${side}`;
      const other = side === "l" || side === "r" ? far.y + far.h / 2 : far.x + far.w / 2;
      ports.set(key, [...(ports.get(key) ?? []), { r, end, other }]);
    }
  }
  for (const [key, list] of ports) {
    const [id, side] = [key.slice(0, key.lastIndexOf(":")), key.slice(key.lastIndexOf(":") + 1) as Side];
    const node = byId.get(id);
    const box = boxes.get(id);
    if (!node || !box) continue;
    const vertical = side === "l" || side === "r";
    const room = (vertical ? box.h : box.w) - 28;
    const step = list.length > 1 ? Math.min(16, room / (list.length - 1)) : 0;
    list.sort((a, b) => a.other - b.other || a.r.index - b.r.index);
    list.forEach((p, i) => {
      const off = Math.round((i - (list.length - 1) / 2) * step);
      const pts = p.r.cand.pts;
      const a = p.end === "from" ? 0 : pts.length - 1;
      const b = p.end === "from" ? 1 : pts.length - 2;
      const axis = vertical ? 1 : 0;
      pts[a]![axis] += off;
      pts[b]![axis] += off;
      const pull = inset(node, box, side, off);
      if (pull > 0) {
        const dir = side === "l" || side === "t" ? 1 : -1;
        pts[a]![vertical ? 0 : 1] += dir * pull;
      }
    });
  }

  // Lines, heads and chips.
  const chips: Box[] = [];
  // A chip keeps off the nodes and off the groups' titles.
  const nodeBoxes = [
    ...all.map(([, b]) => b),
    ...regions.map((g) => ({
      x: g.box.x + 8,
      y: g.box.y + 4,
      w: Math.min(g.box.w - 16, textWidth((g.name ?? g.id).toUpperCase(), 11) * 1.15 + 20),
      h: 28,
    })),
  ];
  const routes = routed.map((r): FlowRoute => {
    const e = flow.edges[r.index]!;
    const points = simplify(r.cand.pts);
    const tip = points[points.length - 1]!;
    const prev = points[points.length - 2] ?? tip;
    const head = e.arrow === "--" ? null : headAt(tip, prev);
    // The line stops inside the head, so its square end never shows past the tip.
    const line = points.map((p) => [...p] as Pt);
    if (head && e.arrow !== "-->") {
      const end = line[line.length - 1]!;
      end[0] -= Math.sign(tip[0] - prev[0]) * 4;
      end[1] -= Math.sign(tip[1] - prev[1]) * 4;
    }
    const text = flowChipText(e);
    let chip: FlowChip | null = null;
    if (text !== "" || e.arrow === "~>") {
      const w = text === "" ? 22 : chipW(text, e.arrow);
      const rect = (c: Pt): Box => ({ x: c[0] - w / 2, y: c[1] - FLOW_CHIP_H / 2, w, h: FLOW_CHIP_H });
      const tries = r.loop ? [0.45] : [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8];
      let at = along(points, tries[0]!);
      for (const f of tries) {
        const c = along(points, f);
        const box = rect(c);
        if (!nodeBoxes.some((b) => overlaps(box, b, 2)) && !chips.some((b) => overlaps(box, b, 4))) {
          at = c;
          break;
        }
      }
      chips.push(rect(at));
      chip = { x: Math.round(at[0]), y: Math.round(at[1]), w, h: FLOW_CHIP_H, text };
    }
    return { index: r.index, arrow: e.arrow, d: rounded(line), points, head, chip, from: r.cand.from, to: r.cand.to };
  });
  // Two chips with nowhere else to go (arrows side by side, there and back)
  // part sideways, each staying against its own line.
  const placed = routes.flatMap((r) => (r.chip ? [r.chip] : []));
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const [a, b] = placed[i]!.x <= placed[j]!.x ? [placed[i]!, placed[j]!] : [placed[j]!, placed[i]!];
        if (Math.abs(a.y - b.y) >= FLOW_CHIP_H + 4) continue;
        const over = a.x + a.w / 2 + 4 - (b.x - b.w / 2);
        if (over <= 0) continue;
        a.x -= Math.ceil(over / 2);
        b.x += Math.ceil(over / 2);
        moved = true;
      }
    if (!moved) break;
  }
  return routes;
}

/** The box around everything drawn: nodes, groups, arrows and chips. */
export function flowBounds(layout: FlowLayout, routes: readonly FlowRoute[]): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (b: Box) => {
    xs.push(b.x, b.x + b.w);
    ys.push(b.y, b.y + b.h);
  };
  for (const b of layout.boxes.values()) add(b);
  for (const g of layout.groups) add(g.box);
  for (const r of routes) {
    for (const p of r.points) add({ x: p[0], y: p[1], w: 0, h: 0 });
    if (r.chip) add({ x: r.chip.x - r.chip.w / 2, y: r.chip.y - r.chip.h / 2, w: r.chip.w, h: r.chip.h });
  }
  if (xs.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
