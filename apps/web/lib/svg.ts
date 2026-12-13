/**
 * Pure SVG renderer for an Archer document — no React, no DOM. Powers the
 * public embed endpoint (`/share/<slug>/image.svg`) so a README can show a live
 * architecture diagram. Mirrors the canvas look in `components/nodes.tsx`:
 * the document's top level, planes as regions, and each component as a box
 * (one with components nested in it says how many).
 */

import { ARCHER_MARK } from "./archerMark";
import {
  EMPTY_PLANE_SIZE,
  LEAF_SIZE,
  autoLayout,
  connectionKey,
  layoutMap,
  parse,
  planeTree,
  resolveColor,
  shapeOf,
  type ArchDoc,
  type ChangeKind,
  type ComponentNode,
  type PlaneNode,
} from "@archer/lang";
import { GLYPHS, GLYPH_VIEWBOX, lookupType, type Logo } from "@archer/catalog";
import { iconMarkup } from "@archer/catalog/icons";
import { LABEL, labelLayout, shapeGeometry, type ShapeGeometry } from "./shapes";
import {
  BOX_COST,
  bendOf,
  chipWidth,
  routeEdge,
  separateBends,
  untangle,
  type Obstacle,
  type RoutedEdge,
} from "./edgeRoute";

/** One grid cell in pixels (mirrors lib/toFlow.ts, which is client-only). */
const CELL = 40;
const PAD = 40;
const TITLE_H = 36;
/** Height of a plane's title bar (the rule under the name). */
const PLANE_TITLE = 32;

export interface RenderOptions {
  theme?: "light" | "dark";
  showTitle?: boolean;
  /** Paint the ground behind the diagram (default true). Off for in-app thumbnails. */
  background?: boolean;
  /**
   * Product logos to draw catalog types with (`@archer/catalog/logos`); without
   * them every type draws its glyph, as on the landing page.
   */
  logos?: Readonly<Record<string, Logo>>;
  /**
   * Mark changes the way the editor's diff mode does (canvas.css
   * `arch-diff-*`), with a legend in the title row. Pass what `mergeForDiff`
   * returned along with the document drawn (its `doc`).
   */
  diff?: DiffMarks;
}

/** What the diff mode marks: components and planes by path, connections by `connectionKey`. */
export interface DiffMarks {
  components: ReadonlyMap<string, ChangeKind>;
  planes: ReadonlyMap<string, ChangeKind>;
  connections: ReadonlyMap<string, ChangeKind>;
}

interface Palette {
  ground: string;
  surface: string;
  surface2: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  edge: string;
  fallback: string;
  /** Diff marks: added, changed, removed. */
  accent: string;
  warn: string;
  danger: string;
}

/* Copied from app/globals.css tokens. */
const LIGHT: Palette = {
  ground: "#f7f5f1",
  surface: "#ffffff",
  surface2: "#f4f2ee",
  ink: "#1a1916",
  ink2: "#5f5a52",
  ink3: "#9b958b",
  line: "#e7e3dc",
  line2: "#d2ccc3",
  edge: "#8a8479",
  fallback: "#64748b",
  accent: "#1a1916",
  warn: "#b54708",
  danger: "#b42318",
};
const DARK: Palette = {
  ground: "#121315",
  surface: "#161719",
  surface2: "#1c1e21",
  ink: "#ecebe7",
  ink2: "#a5a19a",
  ink3: "#6d6963",
  line: "#26292d",
  line2: "#383c42",
  edge: "#7c8088",
  fallback: "#94a3b8",
  accent: "#ecebe7",
  warn: "#f2a33a",
  danger: "#f0655a",
};

/**
 * A change's mark (canvas.css "Diff view"): its color, and the fill it tints
 * a box with (the `--*-soft` tokens, laid over the ground so it's opaque).
 */
const markOf = (kind: ChangeKind, P: Palette, dark: boolean): { color: string; fill: string } => {
  const color = kind === "added" ? P.accent : kind === "changed" ? P.warn : P.danger;
  return { color, fill: mix(color, P.ground, dark ? 0.14 : kind === "changed" ? 0.12 : 0.1) };
};
const MARK_LABELS: Record<ChangeKind, string> = { added: "Added", changed: "Changed", removed: "Removed" };

const SANS = `-apple-system, "Inter", "Segoe UI", Roboto, sans-serif`;
const MONO = `ui-monospace, "SF Mono", Menlo, monospace`;

const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const alpha = (hex: string, a: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Truncate to fit `width` px at `pxPerChar`, adding an ellipsis. */
const fit = (text: string, width: number, pxPerChar: number): string => {
  const max = Math.max(1, Math.floor(width / pxPerChar));
  return text.length <= max ? text : text.slice(0, Math.max(1, max - 1)) + "…";
};

/**
 * Break `text` into at most `lines` lines of `width` px, at spaces where it
 * can (the canvas's line-clamp); the last line is truncated.
 */
const wrap = (text: string, width: number, pxPerChar: number, lines: number): string[] => {
  const words = text.trim().split(/\s+/);
  const flat = words.join(" ");
  const max = Math.max(1, Math.floor(width / pxPerChar));
  if (flat.length <= max || lines <= 1) return [fit(flat, width, pxPerChar)];
  let head = "";
  for (const word of words) {
    const next = head === "" ? word : `${head} ${word}`;
    if (next.length > max) break;
    head = next;
  }
  if (head === "") head = flat.slice(0, max);
  return [head, ...wrap(flat.slice(head.length), width, pxPerChar, lines - 1)];
};

/** Mix two #rrggbb colors: `t` of `a`, the rest `b` (CSS color-mix in srgb). */
export const mix = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) =>
    Math.round(((pa >> shift) & 255) * t + ((pb >> shift) & 255) * (1 - t));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
};

const luminance = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
const towardWhite = (hex: string, t: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * t);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
};
/** Near-black brand colors vanish on a dark ground — lift them (mirrors useIsDark). */
export const displayColor = (hex: string, dark: boolean): string => {
  if (!dark || !/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const lum = luminance(hex);
  return lum >= 0.22 ? hex : towardWhite(hex, 0.55 - lum);
};

const markupSvg = (body: string, size: number, color: string, x: number, y: number): string =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${GLYPH_VIEWBOX}" style="color:${color}">${body}</svg>`;

const glyphSvg = (key: string, size: number, color: string, x: number, y: number): string =>
  markupSvg(iconMarkup(key) ?? GLYPHS.box!, size, color, x, y);

/** A logo like components/logos.tsx draws it: a mark in its brand color, or artwork as it is. */
const logoSvg = (logo: Logo, size: number, x: number, y: number, dark: boolean): string =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${logo.viewBox}"` +
  (logo.kind === "mono" ? ` style="color:${displayColor(logo.color!, dark)}"` : "") +
  `>${logo.body}</svg>`;

/** A box's icon: the one it picked, else its logo when it has one, else its glyph. */
const iconSvg = (b: Box, size: number, x: number, y: number, dark: boolean): string =>
  b.icon
    ? markupSvg(b.icon, size, b.color, x, y)
    : b.logo
      ? logoSvg(b.logo, size, x, y, dark)
      : glyphSvg(b.glyph, size, b.color, x, y);

/** Whether a component shows an icon (mirrors nodes.tsx): its own, or its type's. */
const hasIcon = (b: Box): boolean => b.icon !== undefined || b.node.type !== undefined;

interface Box {
  path: string;
  node: ComponentNode | PlaneNode;
  x: number;
  y: number;
  w: number;
  h: number;
  plane: boolean;
  /** The planes it sits on, innermost first. */
  on: string[];
  color: string;
  glyph: string;
  logo: Logo | undefined;
  /** Markup of the icon the component picked (`icon <name>`), drawn instead of glyph or logo. */
  icon?: string;
  /** Drawn as a shape (lib/shapes.ts) instead of the card. */
  shape?: ShapeGeometry;
  /** It picked its own color (`color blue`), which `color` is: its card or outline takes a tint of it. */
  colored?: boolean;
  /** How it changed, when drawing a diff (RenderOptions.diff). */
  diff?: ChangeKind;
}

/** A ring 2px outside a box, as the canvas's `box-shadow: 0 0 0 2px` draws it. */
const ringSvg = (x: number, y: number, w: number, h: number, rx: number, color: string): string =>
  `<rect x="${x - 1}" y="${y - 1}" width="${w + 2}" height="${h + 2}" rx="${rx + 1}" fill="none" stroke="${color}" stroke-width="2"/>`;
/** A removed box: faded, its name struck through. */
const FADED = ` opacity="0.7"`;
const STRUCK = ` text-decoration="line-through"`;
const DASHED = ` stroke-width="1.5" stroke-dasharray="4 3"`;

/**
 * How many components are nested in one, in its bottom-right corner (mirrors
 * nodes.tsx NestedBadge): a stack glyph and the count.
 */
const nestedBadge = (x: number, y: number, w: number, h: number, count: number, P: Palette): string => {
  const text = String(count);
  const pw = 4 + 11 + 3 + text.length * 6.5 + 5;
  const px = x + w - 5 - pw;
  const py = y + h - 5 - 16;
  return (
    `<rect x="${px}" y="${py}" width="${pw}" height="16" rx="4" fill="${P.surface2}"/>` +
    glyphSvg("stack", 11, P.ink3, px + 4, py + 2.5) +
    `<text x="${px + 18}" y="${py + 11.5}" font-family='${SANS}' font-size="11" fill="${P.ink3}">${text}</text>`
  );
};

/**
 * The marks a diff uses, each a swatch drawn like the mark and its name,
 * right-aligned to `right`: how wide it is, and its markup.
 */
const legendSvg = (changes: ReadonlySet<ChangeKind>, P: Palette, dark: boolean) => {
  const GAP = 14;
  const items = (["added", "changed", "removed"] as const)
    .filter((k) => changes.has(k))
    .map((kind) => ({ kind, w: 22 + Math.ceil(MARK_LABELS[kind].length * 6.2) }));
  const width = items.reduce((sum, i) => sum + i.w, 0) + GAP * (items.length - 1);
  const svg = (right: number, baseline: number): string => {
    let x = right - width;
    return items
      .map(({ kind, w }) => {
        const m = markOf(kind, P, dark);
        const outline = kind === "removed" ? ` stroke-width="1.5" stroke-dasharray="3 2"` : ` stroke-width="2"`;
        const s =
          `<rect x="${x + 1}" y="${baseline - 10}" width="14" height="11" rx="3" fill="${m.fill}" stroke="${m.color}"${outline}/>` +
          `<text x="${x + 22}" y="${baseline}" font-family='${SANS}' font-size="11" fill="${P.ink2}">${MARK_LABELS[kind]}</text>`;
        x += w + GAP;
        return s;
      })
      .join("");
  };
  return { width, svg };
};

/** How far in from each side of a box its edges end: a shape's outline, or the card's border. */
const NO_INSET = { t: 0, r: 0, b: 0, l: 0 };
const insets = (b: Box) => b.shape?.anchors ?? NO_INSET;

export function renderArchSvg(source: string, opts: RenderOptions = {}): string {
  const dark = opts.theme === "dark";
  const P = dark ? DARK : LIGHT;
  const showTitle = opts.showTitle ?? true;
  const background = opts.background ?? true;

  let doc: ArchDoc;
  try {
    const parsed = parse(source);
    if (parsed.diagnostics.some((d) => d.severity === "error" && d.code === "E001"))
      throw new Error("parse error");
    doc = autoLayout(parsed.doc);
  } catch {
    return invalidSvg(P, background);
  }

  const layout = layoutMap(doc);
  const boxes: Box[] = [];
  const tree = planeTree({ components: doc.components, planes: doc.planes });

  const walk = (on: PlaneNode | undefined, origin: [number, number], chain: string[]) => {
    for (const item of tree.itemsOn(on)) {
      const path = item.id;
      const entry = layout.get(path);
      const at = entry?.at ?? [0, 0];
      const plane = item.kind === "plane";
      const size = entry?.size ?? (plane ? EMPTY_PLANE_SIZE : LEAF_SIZE);
      const abs: [number, number] = [origin[0] + at[0] * CELL, origin[1] + at[1] * CELL];
      const type = item.type ? lookupType(item.type) : undefined;
      const shape = item.kind === "component" ? shapeOf(item) : "box";
      const icon = item.kind === "component" ? iconMarkup(item.icon) : undefined;
      const own = item.kind === "component" ? resolveColor(item.color) : undefined;
      const w = size[0] * CELL;
      const h = size[1] * CELL;
      const diff = (plane ? opts.diff?.planes : opts.diff?.components)?.get(path);
      boxes.push({
        path,
        node: item,
        x: abs[0],
        y: abs[1],
        w,
        h,
        plane,
        on: chain,
        color: displayColor(own ?? type?.color ?? P.fallback, dark),
        glyph: type?.glyph ?? "box",
        logo: type?.logo === undefined ? undefined : opts.logos?.[type.logo],
        ...(icon !== undefined ? { icon } : {}),
        ...(shape !== "box" ? { shape: shapeGeometry(shape, w, h) } : {}),
        ...(own !== undefined ? { colored: true } : {}),
        ...(diff !== undefined ? { diff } : {}),
      });
      if (item.kind === "plane") walk(item, abs, [path, ...chain]);
    }
  };
  walk(undefined, [0, 0], []);

  if (boxes.length === 0) return emptySvg(P, doc.title, showTitle, background);

  // Bounds → translate so the diagram starts at (PAD, PAD + title).
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  const top = PAD + (showTitle ? TITLE_H : 0);
  const dx = PAD - minX;
  const dy = top - minY;
  const width = Math.ceil(maxX - minX + PAD * 2);
  const height = Math.ceil(maxY - minY + PAD + top);

  const byPath = new Map(boxes.map((b) => [b.path, b]));
  const out: string[] = [];

  // Planes first (behind), then leaves, so nested leaves paint over their parent.
  const ordered = [...boxes].sort((a, b) => Number(b.plane) - Number(a.plane));
  for (const b of ordered) {
    const x = b.x + dx;
    const y = b.y + dy;
    const name = b.node.name ?? b.node.id;
    // Diff marks: a ring (added, changed) or a dashed outline, faded (removed).
    const mark = b.diff ? markOf(b.diff, P, dark) : undefined;
    const removed = b.diff === "removed";
    const ring = mark && !removed ? mark.color : undefined;
    if (b.plane) {
      const stroke = removed ? mark!.color : alpha(b.color, 0.35);
      const fill = b.node.type ? alpha(b.color, 0.05) : (mark?.fill ?? alpha(P.surface2, 0.5));
      out.push(
        `<g${removed ? FADED : ""}>` +
          `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="8" fill="${fill}" stroke="${stroke}"${removed ? DASHED : ""}/>` +
          (ring ? ringSvg(x, y, b.w, b.h, 8, ring) : "") +
          `<path d="M${x + 0.5} ${y + 32}h${b.w - 1}" stroke="${alpha(b.color, 0.2)}"/>` +
          iconSvg(b, 16, x + 10, y + 8, dark) +
          `<text x="${x + 32}" y="${y + 20.5}" font-family='${SANS}' font-size="12" font-weight="600" fill="${P.ink}"${removed ? STRUCK : ""}>${esc(fit(name, b.w - 44 - (b.node.type ? b.node.type.length * 6 + 10 : 0), 6.8))}</text>` +
          (b.node.type
            ? `<text x="${x + b.w - 10}" y="${y + 20.5}" text-anchor="end" font-family='${MONO}' font-size="10" fill="${P.ink3}">${esc(b.node.type)}</text>`
            : "") +
          `</g>`,
      );
    } else if (b.shape) {
      out.push(shapeSvg(b, x, y, P, dark));
    } else {
      const nested = b.node.kind === "component" ? b.node.children.length : 0;
      const sub = b.node.type ?? "component";
      const tileX = x + 12;
      const tileY = y + (b.h - 32) / 2;
      const tile = hasIcon(b);
      const textX = tile ? x + 12 + 32 + 10 : x + 12;
      const textW = b.w - (textX - x) - 10;
      const midY = y + b.h / 2;
      const fill = mark?.fill ?? (b.colored ? mix(b.color, P.surface, 0.05) : P.surface);
      const stroke = removed ? mark!.color : b.colored ? mix(b.color, P.line2, 0.45) : P.line2;
      out.push(
        `<g${removed ? FADED : ""}>` +
          // A second card behind it, like a stack, when components are nested in it
          // (a ring takes its place, as the canvas's box-shadow does).
          (nested > 0 && !ring
            ? `<rect x="${x + 3}" y="${y + 3}" width="${b.w}" height="${b.h}" rx="6" fill="${P.surface}" stroke="${P.line2}"/>`
            : "") +
          `<rect x="${x}" y="${y}" width="${b.w}" height="${b.h}" rx="6" fill="${fill}" stroke="${stroke}"${removed ? DASHED : ""}/>` +
          (ring ? ringSvg(x, y, b.w, b.h, 6, ring) : "") +
          // A vendor's square icon (AWS) takes the tinted tile's place.
          (!tile
            ? ""
            : b.logo?.kind === "tile" && !b.icon
              ? logoSvg(b.logo, 32, tileX, tileY, dark)
              : `<rect x="${tileX}" y="${tileY}" width="32" height="32" rx="6" fill="${alpha(b.color, 0.14)}"/>` +
                iconSvg(b, 18, tileX + 7, tileY + 7, dark)) +
          `<text x="${textX}" y="${midY - 2}" font-family='${SANS}' font-size="13" font-weight="600" fill="${P.ink}"${removed ? STRUCK : ""}>${esc(fit(name, textW, 6.8))}</text>` +
          `<text x="${textX}" y="${midY + 12}" font-family='${MONO}' font-size="10" fill="${P.ink3}">${esc(fit(sub, textW, 6.2))}</text>` +
          (nested > 0 ? nestedBadge(x, y, b.w, b.h, nested, P) : "") +
          `</g>`,
      );
    }
  }

  // Edges, then their label chips over all of them (as on the canvas, where
  // labels sit above every edge), so a later edge never strikes through a chip.
  const edgeOut: string[] = [];
  const chipOut: string[] = [];
  const leafRects = boxes
    .filter((b) => !b.plane)
    .map((b) => ({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }));
  const chipRects: { x: number; y: number; w: number; h: number }[] = [];
  /** Arrowheads in use, by marker id: one per direction and color. */
  const markers = new Map<string, { start: boolean; color: string }>();
  const arrowhead = (start: boolean, change: ChangeKind | undefined, color: string): string => {
    const id = `arrow-${start ? "start" : "end"}${change ? `-${change}` : ""}`;
    markers.set(id, { start, color });
    return `url(#${id})`;
  };
  const changes = new Set<ChangeKind>();
  for (const b of boxes) if (b.diff) changes.add(b.diff);
  // Routed like the canvas (lib/edgeRoute.ts): bends go where the path clears
  // boxes and plane title bars, and around unrelated planes when possible.
  const obstaclesFor = (source: string, target: string): Obstacle[] => {
    const list: Obstacle[] = [];
    const related = new Set([...(byPath.get(source)?.on ?? []), ...(byPath.get(target)?.on ?? [])]);
    for (const b of boxes) {
      if (b.path === source || b.path === target) continue;
      const r = { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h };
      if (!b.plane) {
        list.push({ ...r, cost: BOX_COST });
        continue;
      }
      list.push({ ...r, h: PLANE_TITLE, cost: BOX_COST / 4 });
      if (!related.has(b.path)) list.push({ ...r, cost: BOX_COST / 20 });
    }
    return list;
  };
  // A connection to something nested in a component is drawn to that component.
  const boxFor = (path: readonly string[]) => {
    const b = byPath.get(path[0] ?? "");
    return b && !b.plane ? b : undefined;
  };
  const routed: (RoutedEdge & { c: ArchDoc["connections"][number] })[] = [];
  for (const c of doc.connections) {
    const s = boxFor(c.source);
    const t = boxFor(c.target);
    if (!s || !t || s === t) continue;
    const sr = { x: s.x + dx, y: s.y + dy, w: s.w, h: s.h };
    const tr = { x: t.x + dx, y: t.y + dy, w: t.w, h: t.h };
    const route = routeEdge(
      sr,
      tr,
      obstaclesFor(s.path, t.path),
      chipWidth(c.type, c.label, c.payloads.length),
    );
    const headAtTarget = c.arrow !== "--";
    routed.push({ c, source: s.path, target: t.path, s: sr, t: tr, route, headAtTarget });
  }
  // Untangle shared handles, then keep parallel bends from merging.
  untangle(routed, obstaclesFor);
  separateBends(routed.map((e) => bendOf(e.route, e.s, e.t, e.source, e.target)));
  // Edges from one side of a box to several others (a component whose
  // nested parts connect out, say) share a trunk, so a chip on it can't say
  // which branch it labels: those chips go on their own branch first.
  const partners = new Map<string, Set<string>>();
  const meet = (box: string, side: string, other: string) => {
    const k = `${box}:${side}`;
    partners.set(k, (partners.get(k) ?? new Set()).add(other));
  };
  for (const e of routed) {
    meet(e.source, e.route.from, e.target);
    meet(e.target, e.route.to, e.source);
  }
  const fanned = (box: string, side: string) => (partners.get(`${box}:${side}`)?.size ?? 0) > 1;
  for (const { c, source, target, s: sr, t: tr, route } of routed) {
    const fanOut = fanned(source, route.from) && !fanned(target, route.to);
    const fanIn = fanned(target, route.to) && !fanned(source, route.from);
    // Edges end where a shape's outline crosses the middle of the side.
    const si = insets(byPath.get(source)!);
    const ti = insets(byPath.get(target)!);
    let p1: { x: number; y: number };
    let p2: { x: number; y: number };
    let d: string;
    // Candidate positions for the label chip: the bend first, then the
    // near-source and near-target segments (a fan's own branch before its
    // shared trunk). The first one that overlaps no leaf node and no earlier
    // chip wins.
    const candidates: { x: number; y: number }[] = [];
    if (route.corner) {
      const right = route.from === "r";
      const down = route.to === "t";
      p1 = { x: right ? sr.x + sr.w - si.r : sr.x + si.l, y: sr.y + sr.h / 2 };
      p2 = { x: tr.x + tr.w / 2, y: down ? tr.y + ti.t : tr.y + tr.h - ti.b };
      d = `M${p1.x} ${p1.y}H${p2.x}V${p2.y}`;
      const legs = [
        { x: (p1.x + p2.x) / 2, y: p1.y },
        { x: p2.x, y: (p1.y + p2.y) / 2 },
      ];
      candidates.push(...(fanOut ? legs.reverse() : legs));
    } else if (route.horizontal) {
      const right = route.from === "r";
      const sign = right ? 1 : -1;
      p1 = { x: right ? sr.x + sr.w - si.r : sr.x + si.l, y: sr.y + sr.h / 2 };
      p2 = { x: right ? tr.x + ti.l : tr.x + tr.w - ti.r, y: tr.y + tr.h / 2 };
      const mx = route.mid;
      d = `M${p1.x} ${p1.y}H${mx}V${p2.y}H${p2.x}`;
      const bend = { x: mx, y: (p1.y + p2.y) / 2 };
      const near = { x: (p1.x + mx) / 2, y: p1.y };
      const far = { x: (mx + p2.x) / 2, y: p2.y };
      candidates.push(
        ...(fanOut ? [far, bend, near] : fanIn ? [near, bend, far] : [bend, near, far]),
        { x: p1.x + sign * 60, y: p1.y },
      );
    } else {
      const down = route.from === "b";
      p1 = { x: sr.x + sr.w / 2, y: down ? sr.y + sr.h - si.b : sr.y + si.t };
      p2 = { x: tr.x + tr.w / 2, y: down ? tr.y + ti.t : tr.y + tr.h - ti.b };
      const my = route.mid;
      d = `M${p1.x} ${p1.y}V${my}H${p2.x}V${p2.y}`;
      const bend = { x: (p1.x + p2.x) / 2, y: my };
      const near = { x: p1.x, y: (p1.y + my) / 2 };
      const far = { x: p2.x, y: (my + p2.y) / 2 };
      candidates.push(
        ...(fanOut ? [far, bend, near] : fanIn ? [near, bend, far] : [bend, near, far]),
      );
    }
    // Diff marks (canvas.css `arch-edge-diff-*`): colored and thicker, dashed when removed.
    const change = opts.diff?.connections.get(connectionKey(c));
    if (change) changes.add(change);
    const color = change ? markOf(change, P, dark).color : P.edge;
    const markerEnd = c.arrow !== "--" ? ` marker-end="${arrowhead(false, change, color)}"` : "";
    const markerStart = c.arrow === "<->" ? ` marker-start="${arrowhead(true, change, color)}"` : "";
    const stroke = change
      ? `stroke="${color}" stroke-width="2"${change === "removed" ? ` stroke-dasharray="6 4"` : ""}`
      : `stroke="${P.edge}" stroke-width="1.5"`;
    edgeOut.push(`<path d="${d}" fill="none" ${stroke}${markerEnd}${markerStart}/>`);
    const parts: string[] = [];
    if (c.type) parts.push(c.type);
    if (c.label) parts.push(c.label);
    if (parts.length > 0) {
      const label = parts.join(" · ");
      const lw = Math.round(label.length * 6 + 12);
      const clear = (cx: number, cy: number): boolean => {
        const r = { x: cx - lw / 2, y: cy - 9, w: lw, h: 18 };
        const hits = (b: { x: number; y: number; w: number; h: number }) =>
          r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h;
        return !leafRects.some(hits) && !chipRects.some(hits);
      };
      let spot = candidates.find((c) => clear(c.x, c.y));
      if (!spot) {
        // Nothing on the path is free: drop the chip just below whatever it
        // overlaps (a node it passes behind, or an earlier chip).
        spot = { ...candidates[0]! };
        for (let i = 0; i < 4 && !clear(spot.x, spot.y); i++) {
          const r = { x: spot.x - lw / 2, y: spot.y - 9, w: lw, h: 18 };
          const blockers = [...leafRects, ...chipRects].filter(
            (b) => r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h,
          );
          if (blockers.length === 0) break;
          spot.y = Math.max(...blockers.map((b) => b.y + b.h)) + 9 + 6;
        }
      }
      const lx = spot.x;
      const ly = spot.y;
      chipRects.push({ x: lx - lw / 2, y: ly - 9, w: lw, h: 18 });
      const struck = change === "removed" ? STRUCK : "";
      chipOut.push(
        `<g>` +
          `<rect x="${lx - lw / 2}" y="${ly - 9}" width="${lw}" height="18" rx="4" fill="${P.surface}" stroke="${change ? color : P.line}"/>` +
          (c.type
            ? `<text x="${lx - lw / 2 + 6}" y="${ly + 3.5}" font-family='${MONO}' font-size="10" fill="${P.ink2}"${struck}>${esc(c.type)}</text>` +
              (c.label
                ? `<text x="${lx - lw / 2 + 6 + c.type.length * 6 + 4}" y="${ly + 3.5}" font-family='${SANS}' font-size="10" fill="${P.ink}"${struck}>· ${esc(c.label)}</text>`
                : "")
            : `<text x="${lx - lw / 2 + 6}" y="${ly + 3.5}" font-family='${SANS}' font-size="10" fill="${P.ink}"${struck}>${esc(c.label ?? "")}</text>`) +
          `</g>`,
      );
    }
  }

  const defs =
    `<defs>` +
    [...markers]
      .map(([id, m]) =>
        m.start
          ? `<marker id="${id}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M9 1L1 5L9 9z" fill="${m.color}"/></marker>`
          : `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1 1L9 5L1 9z" fill="${m.color}"/></marker>`,
      )
      .join("") +
    `</defs>`;

  // A diff's legend takes the wordmark's place, and widens the image when the title needs the room.
  const legend = showTitle && changes.size > 0 ? legendSvg(changes, P, dark) : null;
  const W = legend ? Math.max(width, Math.ceil(PAD + doc.title.length * 9 + 32 + legend.width + PAD)) : width;
  const title = showTitle
    ? `<text x="${PAD}" y="${PAD + 12}" font-family='${SANS}' font-size="16" font-weight="700" fill="${P.ink}">${esc(doc.title)}</text>` +
      (legend
        ? legend.svg(W - PAD, PAD + 12)
        : `<g transform="translate(${W - PAD - 49} ${PAD + 1})" fill="${P.ink3}"><path transform="scale(.13)" d="${ARCHER_MARK}"/>` +
          `<text x="16" y="11" font-family='Inter, sans-serif' font-size="11" font-weight="600" letter-spacing="-.065em">Archer</text></g>`)
    : "";

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(doc.title)}">` +
    `<title>${esc(doc.title)}</title>` +
    defs +
    (background ? `<rect width="${W}" height="${height}" fill="${P.ground}"/>` : "") +
    title +
    out.join("") +
    edgeOut.join("") +
    chipOut.join("") +
    `</svg>`
  );
}

/**
 * A component drawn as its shape (mirrors nodes.tsx ArchShapeNode): the
 * outline, tinted by its color or type, then the label centered in the shape's
 * middle, with as much of glyph, name and tag as `labelLayout` finds room for.
 */
function shapeSvg(b: Box, x: number, y: number, P: Palette, dark: boolean): string {
  const g = b.shape!;
  const typed = b.node.type !== undefined;
  // Tinted by its own color or a type that resolves; an unknown type keeps the
  // plain outline, as on the canvas.
  const tinted = b.colored === true || lookupType(b.node.type) !== undefined;
  // A shape shows its diff on the outline (canvas.css), not as a ring round its box.
  const mark = b.diff ? markOf(b.diff, P, dark).color : undefined;
  const removed = b.diff === "removed";
  const stroke = mark ?? (tinted ? mix(b.color, P.line2, 0.45) : P.line2);
  const fill = mark ? mix(mark, P.surface, removed ? 0.1 : 0.12) : tinted ? mix(b.color, P.surface, 0.05) : P.surface;
  const outline = mark ? (removed ? ` stroke-width="1.5" stroke-dasharray="5 3"` : ` stroke-width="2"`) : "";
  const inside = b.node.kind === "component" ? b.node.children.length : 0;
  const sub = b.node.type ?? "";
  const c = g.content;
  const layout = labelLayout(c, hasIcon(b), sub !== "");
  const inline = layout.glyph === "inline" ? 14 + 6 : 0;
  const lines = wrap(b.node.name ?? b.node.id, c.w - inline, 6.8, layout.lines);
  const height =
    (layout.glyph === "above" ? LABEL.glyph + LABEL.gap : 0) +
    lines.length * LABEL.nameLine +
    (layout.sub ? LABEL.subGap + LABEL.subLine : 0);
  const mid = x + c.x + c.w / 2;
  let top = y + c.y + (c.h - height) / 2;

  let svg =
    `<g transform="translate(${x} ${y})">` +
    g.parts.map((d) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-linejoin="round"${outline}/>`).join("") +
    (g.details ? `<path d="${g.details}" fill="none" stroke="${stroke}"/>` : "") +
    (g.dots ? `<path d="${g.dots}" fill="${stroke}"/>` : "") +
    `</g>`;
  if (layout.glyph === "above") {
    svg += iconSvg(b, LABEL.glyph, mid - LABEL.glyph / 2, top, dark);
    top += LABEL.glyph + LABEL.gap;
  }
  const name = (text: string, tx: number, ty: number, anchor: string) =>
    `<text x="${tx}" y="${ty}"${anchor} font-family='${SANS}' font-size="13" font-weight="600" fill="${P.ink}"${removed ? STRUCK : ""}>${esc(text)}</text>`;
  lines.forEach((line, i) => {
    const lineTop = top + i * LABEL.nameLine;
    if (i === 0 && inline > 0) {
      // Glyph and text centered together, the glyph leading.
      const left = mid - (Math.min(line.length * 6.8, c.w - inline) + inline) / 2;
      svg += iconSvg(b, 14, left, lineTop + 1, dark) + name(line, left + inline, lineTop + 12, "");
    } else svg += name(line, mid, lineTop + 12, ` text-anchor="middle"`);
  });
  top += lines.length * LABEL.nameLine;
  if (layout.sub)
    svg += `<text x="${mid}" y="${top + LABEL.subGap + 10}" text-anchor="middle" font-family='${typed ? MONO : SANS}' font-size="10" fill="${P.ink3}">${esc(fit(sub, c.w, 6.2))}</text>`;
  if (inside > 0) svg += nestedBadge(x, y, b.w, b.h, inside, P);
  return `<g${removed ? FADED : ""}>${svg}</g>`;
}

const invalidSvg = (P: Palette, background: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80" viewBox="0 0 320 80">${background ? `<rect width="320" height="80" rx="8" fill="${P.ground}" stroke="${P.line}"/>` : ""}<text x="160" y="45" text-anchor="middle" font-family='${SANS}' font-size="13" fill="${P.ink2}">Invalid document</text></svg>`;

const emptySvg = (P: Palette, title: string, showTitle: boolean, background: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120"><title>${esc(title)}</title>` +
  (background ? `<rect width="320" height="120" rx="8" fill="${P.ground}" stroke="${P.line}"/>` : "") +
  (showTitle
    ? `<text x="20" y="34" font-family='${SANS}' font-size="16" font-weight="700" fill="${P.ink}">${esc(title)}</text>`
    : "") +
  `<text x="20" y="72" font-family='${SANS}' font-size="12" fill="${P.ink3}">No components yet</text></svg>`;

/* ------------------------------------------- Shared with lib/viewSvg.ts */

export type { Palette };
export const PALETTES: Record<"light" | "dark", Palette> = { light: LIGHT, dark: DARK };
export { esc as escapeXml, fit as fitText, SANS as SANS_FONT, MONO as MONO_FONT };

/**
 * A component's icon as the canvas draws it (its own icon, else its type's
 * logo, else its type's glyph) at (x, y), or "" for an untyped component
 * with no icon of its own.
 */
export function componentIconSvg(
  node: ComponentNode,
  size: number,
  x: number,
  y: number,
  dark: boolean,
  logos?: Readonly<Record<string, Logo>>,
): string {
  const P = dark ? DARK : LIGHT;
  const type = node.type ? lookupType(node.type) : undefined;
  const icon = iconMarkup(node.icon);
  if (!icon && !node.type) return "";
  const color = displayColor(resolveColor(node.color) ?? type?.color ?? P.fallback, dark);
  if (icon) return markupSvg(icon, size, color, x, y);
  const logo = type?.logo === undefined ? undefined : logos?.[type.logo];
  return logo ? logoSvg(logo, size, x, y, dark) : glyphSvg(type?.glyph ?? "box", size, color, x, y);
}
