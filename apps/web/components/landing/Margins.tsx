import type { CSSProperties } from "react";
import { GLYPHS, GLYPH_VIEWBOX } from "@archer/catalog";
import {
  MARGIN_ART,
  MARGIN_BANDS,
  MARGIN_NODE,
  type MarginArt,
  type MarginArtName,
  type MarginBand,
  type MarginSide as Side,
} from "@/lib/landingMargins";
import { shapeGeometry } from "@/lib/shapes";
import { cx } from "../ui";

// What the landing page draws outside its ruled column: the canvas the page
// sits on. A dot grid fades away from the column (`MarginGrid`, behind the
// page), every rule runs on past its diamond joint, and here and there the
// joint is wired to a few components in outline, in the canvas's own shapes.
// Decorative, static, and only there when the window is wider than the
// column; `.landing-margin*` in landing.css places and fades it.

/** An arrowhead's length and half its width. */
const HEAD = 7;
const HEAD_HALF = 3.5;
/** A node's glyph, in pixels. */
const GLYPH = 16;
/** Room kept around a drawing inside its box, so nothing is cut at the mask's edge. */
const PAD = 12;

/**
 * Both margins of one band: its rule run on past the joints, and the band's
 * drawings. Goes straight inside the band (a `.landing-joints` row), which it
 * is placed against. `at` is where the band's rule is: its bottom edge, or
 * the top for the footer.
 */
export function Margins({ band, at = "bottom" }: { band: MarginBand; at?: "top" | "bottom" }) {
  const art: { left?: MarginArtName; right?: MarginArtName } = MARGIN_BANDS[band];
  return (
    <>
      <Margin side="left" at={at} art={art.left} />
      <Margin side="right" at={at} art={art.right} />
    </>
  );
}

function Margin({ side, at, art }: { side: "left" | "right"; at: "top" | "bottom"; art?: MarginArtName }) {
  const drawn = art && draw(MARGIN_ART[art], side === "left" ? -1 : 1);
  // How far the box reaches above and below the rule.
  const up = drawn ? drawn.up : PAD;
  const down = drawn ? drawn.down : PAD;
  return (
    <div
      aria-hidden
      className={cx("landing-margin", `landing-margin-${side}`, at === "top" && "landing-margin-top")}
      style={{ "--up": `${up}px`, "--down": `${down}px` } as CSSProperties}
    >
      <span className="landing-margin-rule" />
      {drawn && (
        <svg className="landing-margin-art" width={1} height={1} overflow="visible">
          {drawn.edges}
          {drawn.nodes}
        </svg>
      )}
    </div>
  );
}

type Point = [x: number, y: number];

/** A node's box and outline, in SVG coordinates (`dir` -1 mirrors `u` for the left margin). */
function place(node: MarginArt["nodes"][string], dir: 1 | -1) {
  const w = node.w ?? MARGIN_NODE.w;
  const h = node.h ?? MARGIN_NODE.h;
  const x = dir * node.u - w / 2;
  const y = node.v - h / 2;
  return { x, y, w, h, geo: shapeGeometry(node.shape, w, h), glyph: node.glyph };
}

type Placed = ReturnType<typeof place>;

/** Where a connection meets a side of a node: the middle of that side of its outline. */
function anchor(node: Placed, side: Side): Point {
  const { x, y, w, h, geo } = node;
  if (side === "t") return [x + w / 2, y + geo.anchors.t];
  if (side === "b") return [x + w / 2, y + h - geo.anchors.b];
  if (side === "l") return [x + geo.anchors.l, y + h / 2];
  return [x + w - geo.anchors.r, y + h / 2];
}

const horizontal = (side: Side) => side === "l" || side === "r";

/** A right-angled route from `a`, leaving by `out`, to `b`, arriving at `into`. */
function route(a: Point, out: Side, b: Point, into: Side): Point[] {
  if (horizontal(out) && horizontal(into)) {
    if (a[1] === b[1]) return [a, b];
    const mid = (a[0] + b[0]) / 2;
    return [a, [mid, a[1]], [mid, b[1]], b];
  }
  if (!horizontal(out) && !horizontal(into)) {
    if (a[0] === b[0]) return [a, b];
    const mid = (a[1] + b[1]) / 2;
    return [a, [a[0], mid], [b[0], mid], b];
  }
  return horizontal(out) ? [a, [b[0], a[1]], b] : [a, [a[0], b[1]], b];
}

/** An arrowhead with its tip at `tip`, pointing the way `from` → `tip` runs. */
function head(from: Point, tip: Point): string {
  const dx = Math.sign(tip[0] - from[0]);
  const dy = Math.sign(tip[1] - from[1]);
  const back: Point = [tip[0] - dx * HEAD, tip[1] - dy * HEAD];
  // Across the line: swap the axes.
  return [tip, [back[0] + dy * HEAD_HALF, back[1] + dx * HEAD_HALF], [back[0] - dy * HEAD_HALF, back[1] - dx * HEAD_HALF]]
    .map((p) => p.join(","))
    .join(" ");
}

function draw(art: MarginArt, dir: 1 | -1) {
  const placed = Object.fromEntries(Object.entries(art.nodes).map(([id, node]) => [id, place(node, dir)]));
  // A side named in the drawing is on the right margin; the left margin swaps left and right.
  const flip = (side: Side): Side => (dir === 1 ? side : side === "l" ? "r" : side === "r" ? "l" : side);

  const edges = art.edges.map((edge, i) => {
    const out = flip(edge.out);
    const into = flip(edge.in);
    const a: Point = edge.from === "joint" ? [0, 0] : anchor(placed[edge.from]!, out);
    const b = anchor(placed[edge.to]!, into);
    const points = route(a, out, b, into);
    return (
      <g key={i}>
        <polyline
          points={points.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="var(--margin-line)"
          strokeDasharray={edge.dashed ? "4 4" : undefined}
        />
        <polygon points={head(points[points.length - 2]!, b)} fill="var(--margin-line)" />
      </g>
    );
  });

  const nodes = Object.entries(placed).map(([id, { x, y, geo, glyph }]) => (
    <g key={id} transform={`translate(${x} ${y})`}>
      {geo.parts.map((d, i) => (
        <path key={i} d={d} fill="var(--bg)" stroke="var(--margin-line)" strokeLinejoin="round" />
      ))}
      {geo.details && <path d={geo.details} fill="none" stroke="var(--margin-line)" />}
      {geo.dots && <path d={geo.dots} fill="var(--margin-line)" />}
      {glyph && (
        <svg
          x={geo.content.x + geo.content.w / 2 - GLYPH / 2}
          y={geo.content.y + geo.content.h / 2 - GLYPH / 2}
          width={GLYPH}
          height={GLYPH}
          viewBox={GLYPH_VIEWBOX}
          color="var(--margin-glyph)"
          dangerouslySetInnerHTML={{ __html: GLYPHS[glyph] ?? GLYPHS.box! }}
        />
      )}
    </g>
  ));

  const boxes = Object.values(placed);
  return {
    edges,
    nodes,
    up: Math.max(0, -Math.min(...boxes.map((b) => b.y))) + PAD,
    down: Math.max(0, ...boxes.map((b) => b.y + b.h)) + PAD,
  };
}

/**
 * The canvas's dot grid in both margins, the page's whole height, fading away
 * from the column. Part of the page's backdrop.
 */
export function MarginGrid() {
  return (
    <>
      <div aria-hidden className="landing-margin-grid landing-margin-grid-left" />
      <div aria-hidden className="landing-margin-grid landing-margin-grid-right" />
    </>
  );
}
