import type { ModelNode } from "@archer/lang";

/**
 * Geometry for data models (spec §6.2), and what every view's geometry
 * shares: boxes, placed positions and text widths. Pure. Entities go in
 * columns by rank: what is referred to sits left of what refers to it. Flows
 * have their own geometry (`flowLayout`).
 */

/** Rough width of an Inter label at `px` (12 unless given); good enough to size boxes. */
export const textWidth = (text: string, px = 12): number => Math.ceil(text.length * px * 0.55);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RankNode {
  id: string;
  w: number;
  h: number;
  lane?: number;
}

const MARGIN = 32;
const COL_GAP = 88;
const ROW_GAP = 28;
const LANE_PAD = 28;

/** Rank by longest path over forward edges; back edges (found by DFS from the sources) don't count. */
function ranks(ids: string[], edges: { from: string; to: string }[]): Map<string, number> {
  const out = new Map<string, string[]>();
  for (const id of ids) out.set(id, []);
  for (const e of edges) if (out.has(e.from) && out.has(e.to) && e.from !== e.to) out.get(e.from)!.push(e.to);
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) if (e.from !== e.to && indeg.has(e.to)) indeg.set(e.to, indeg.get(e.to)! + 1);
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
  for (const id of ids) if (indeg.get(id) === 0 && !state.has(id)) visit(id);
  for (const id of ids) if (!state.has(id)) visit(id);
  const rank = new Map(ids.map((id) => [id, 0]));
  // Longest path: relax in topological order of the forward graph.
  const fwd = edges.filter((e) => e.from !== e.to && !back.has(`${e.from}>${e.to}`) && rank.has(e.from) && rank.has(e.to));
  const deg = new Map(ids.map((id) => [id, 0]));
  for (const e of fwd) deg.set(e.to, deg.get(e.to)! + 1);
  const queue = ids.filter((id) => deg.get(id) === 0);
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const e of fwd) {
      if (e.from !== id) continue;
      rank.set(e.to, Math.max(rank.get(e.to)!, rank.get(id)! + 1));
      deg.set(e.to, deg.get(e.to)! - 1);
      if (deg.get(e.to) === 0) queue.push(e.to);
    }
  }
  return rank;
}

interface RankLayout {
  boxes: Map<string, Box>;
  /** Each lane's band (flows): top and height. */
  lanes: { y: number; h: number }[];
  width: number;
  height: number;
}

/**
 * Columns by rank, rows by lane (when given), and within a cell nodes stacked
 * in order of their predecessors' positions.
 */
/** Grid cell of a view's placed positions (`at` in the layout block): half the canvas's. */
export const VIEW_CELL = 20;

/** Placed positions by node id, in grid cells. */
export type Placed = ReadonlyMap<string, readonly [number, number]>;

function rankLayout(
  nodes: RankNode[],
  edges: { from: string; to: string; label?: string }[],
  laneCount: number,
  left: number,
  placed: Placed = new Map(),
): RankLayout {
  // Wide enough that a forward edge's label fits on its last leg.
  const gap = Math.max(COL_GAP, ...edges.map((e) => (e.label ? textWidth(e.label) + 64 : 0)));
  const rank = ranks(nodes.map((n) => n.id), edges);
  const cols = Math.max(0, ...nodes.map((n) => rank.get(n.id)! + 1));
  const colW = Array.from({ length: cols }, (_, c) => Math.max(0, ...nodes.filter((n) => rank.get(n.id) === c).map((n) => n.w)));
  const colX: number[] = [];
  let x = left;
  for (let c = 0; c < cols; c++) {
    colX.push(x);
    x += colW[c]! + gap;
  }
  const lanes = Math.max(1, laneCount);
  // Cells: (lane, column) → nodes, in order (predecessor barycenter, then document order).
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  const cell = (n: RankNode) => `${n.lane ?? 0}:${rank.get(n.id)}`;
  const cells = new Map<string, RankNode[]>();
  for (const n of nodes) {
    const k = cell(n);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(n);
  }
  for (const list of cells.values()) {
    const bary = (n: RankNode) => {
      const preds = edges.filter((e) => e.to === n.id && e.from !== n.id).map((e) => order.get(e.from) ?? 0);
      return preds.length ? preds.reduce((a, b) => a + b, 0) / preds.length : order.get(n.id)!;
    };
    list.sort((a, b) => bary(a) - bary(b) || order.get(a.id)! - order.get(b.id)!);
  }
  // Lane heights: the tallest stack in any of its cells.
  const laneH = Array.from({ length: lanes }, (_, l) => {
    let h = 0;
    for (let c = 0; c < cols; c++) {
      const list = cells.get(`${l}:${c}`) ?? [];
      h = Math.max(h, list.reduce((sum, n) => sum + n.h, 0) + Math.max(0, list.length - 1) * ROW_GAP);
    }
    return Math.max(h, 40) + LANE_PAD * 2;
  });
  const laneY: number[] = [];
  let y = MARGIN;
  for (let l = 0; l < lanes; l++) {
    laneY.push(y);
    y += laneH[l]!;
  }
  const boxes = new Map<string, Box>();
  for (const [k, list] of cells) {
    const [l, c] = k.split(":").map(Number) as [number, number];
    const stack = list.reduce((sum, n) => sum + n.h, 0) + Math.max(0, list.length - 1) * ROW_GAP;
    let top = laneY[l]! + (laneH[l]! - stack) / 2;
    for (const n of list) {
      boxes.set(n.id, { x: colX[c]! + (colW[c]! - n.w) / 2, y: top, w: n.w, h: n.h });
      top += n.h + ROW_GAP;
    }
  }
  let width = Math.max(x - gap + MARGIN, left + 200);
  let height = y + MARGIN + 40;
  for (const [id, at] of placed) {
    const b = boxes.get(id);
    if (!b) continue;
    b.x = Math.max(left, at[0] * VIEW_CELL);
    b.y = Math.max(MARGIN, at[1] * VIEW_CELL);
    width = Math.max(width, b.x + b.w + MARGIN);
    height = Math.max(height, b.y + b.h + MARGIN + 40);
  }
  return {
    boxes,
    lanes: laneY.map((ly, i) => ({ y: ly, h: laneH[i]! })),
    width,
    height,
  };
}

/* ---------------------------------------------------------- Data models */

export const ENTITY_HEAD = 34;
export const FIELD_ROW = 24;

export const entitySize = (e: ModelNode["entities"][number]) => {
  const widest = Math.max(
    textWidth(e.name ?? e.id) + 40,
    ...e.fields.map((f) => textWidth(`${f.name}  ${f.type}`) + 64),
  );
  return { w: Math.max(180, Math.min(320, widest)), h: ENTITY_HEAD + Math.max(1, e.fields.length) * FIELD_ROW + 8 };
};

export interface ModelLayout extends RankLayout {
  /** One per reference: from the field's row to the entity (or field) it names. */
  refs: { entity: string; field: string; d: string; many: { x: number; y: number; dir: 1 | -1 }; one: { x: number; y: number; dir: 1 | -1 } }[];
}

export function layoutModel(m: ModelNode, placed?: Placed): ModelLayout {
  const nodes = m.entities.map((e) => ({ id: e.id, ...entitySize(e) }));
  // Referenced entities go left of what refers to them.
  const edges = m.entities.flatMap((e) =>
    e.fields.filter((f) => f.ref && f.ref.entity !== e.id).map((f) => ({ from: f.ref!.entity, to: e.id })),
  );
  const base = rankLayout(nodes, edges, 1, MARGIN, placed);
  const rowY = (box: Box, i: number) => box.y + ENTITY_HEAD + i * FIELD_ROW + FIELD_ROW / 2;
  const refs: ModelLayout["refs"] = [];
  let k = 0;
  for (const e of m.entities) {
    const from = base.boxes.get(e.id)!;
    e.fields.forEach((f, i) => {
      if (!f.ref) return;
      const target = m.entities.find((x) => x.id === f.ref!.entity);
      const to = target ? base.boxes.get(target.id) : undefined;
      if (!target || !to) return;
      const fi = f.ref.field !== undefined ? target.fields.findIndex((x) => x.name === f.ref!.field) : -1;
      const ty = fi >= 0 ? rowY(to, fi) : to.y + ENTITY_HEAD / 2;
      const fy = rowY(from, i);
      let d: string;
      let many: ModelLayout["refs"][number]["many"];
      let one: ModelLayout["refs"][number]["one"];
      if (to.x + to.w < from.x) {
        const mx = Math.round((to.x + to.w + from.x) / 2);
        d = `M${from.x} ${fy} H${mx} V${ty} H${to.x + to.w}`;
        many = { x: from.x, y: fy, dir: -1 };
        one = { x: to.x + to.w, y: ty, dir: 1 };
      } else if (from.x + from.w < to.x) {
        const mx = Math.round((from.x + from.w + to.x) / 2);
        d = `M${from.x + from.w} ${fy} H${mx} V${ty} H${to.x}`;
        many = { x: from.x + from.w, y: fy, dir: 1 };
        one = { x: to.x, y: ty, dir: -1 };
      } else {
        // Same column (or itself): out to the right and back.
        const rx = Math.max(from.x + from.w, to.x + to.w) + 24 + 10 * k++;
        d = `M${from.x + from.w} ${fy} H${rx} V${ty} H${to.x + to.w}`;
        many = { x: from.x + from.w, y: fy, dir: 1 };
        one = { x: to.x + to.w, y: ty, dir: 1 };
      }
      refs.push({ entity: e.id, field: f.name, d, many, one });
    });
  }
  return { ...base, width: base.width + 24 + 10 * k, refs };
}
