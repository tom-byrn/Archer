/**
 * Pure SVG renderer for a document's views (spec §6): flows and data models.
 * Draws the same geometry as the editor (lib/flowLayout.ts,
 * lib/graphLayout.ts) and the flow canvas's look (components/flow.css) in the
 * share image's palette (lib/svg.ts), for `/share/<slug>/image.svg?view=<id>`,
 * the MCP tool `render_project` and the editor's "Download SVG".
 */

import {
  edgeHandoff,
  findComponent,
  findView,
  flowNodeOf,
  flowNumbers,
  parse,
  pathToString,
  viewPositions,
  type ArchDoc,
  type FlowNode,
  type FlowNodeDecl,
  type ModelNode,
} from "@archer/lang";
import { GLYPHS, GLYPH_VIEWBOX, lookupType, type Logo } from "@archer/catalog";
import { iconMarkup } from "@archer/catalog/icons";
import { ENTITY_HEAD, FIELD_ROW, layoutModel, type Box } from "./graphLayout";
import { DECISION_TIP, flowBounds, flowLabel, layoutFlow, noteLines, routeFlow } from "./flowLayout";
import { flowCast, kindMarkup, nodeLook, type NodeLook } from "./flowLook";
import { displayColor, mix, MONO_FONT, PALETTES, SANS_FONT, componentIconSvg, escapeXml as esc, fitText as fit, type Palette } from "./svg";

export interface ViewRenderOptions {
  theme?: "light" | "dark";
  /** Draw the view's name above it (default true). */
  showTitle?: boolean;
  background?: boolean;
  logos?: Readonly<Record<string, Logo>>;
}

const ACCENT = { light: "#1a1916", dark: "#ecebe7" } as const;
const TITLE_H = 44;
const PAD = 16;

interface Ctx {
  P: Palette;
  dark: boolean;
  accent: string;
  doc: ArchDoc;
  logos?: Readonly<Record<string, Logo>>;
}

const text = (x: number, y: number, s: string, size: number, fill: string, extra = ""): string =>
  `<text x="${x}" y="${y}" font-family='${SANS_FONT}' font-size="${size}" fill="${fill}"${extra}>${esc(s)}</text>`;

/* ----------------------------------------------------------------- Flow */

const markup = (body: string, size: number, color: string, x: number, y: number): string =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${GLYPH_VIEWBOX}" style="color:${color}">${body}</svg>`;

/** A node's icon like the canvas picks it: its own, its component's (a step, a state), else its kind's mark. */
function markSvg(c: Ctx, n: FlowNodeDecl, look: NodeLook, color: string, size: number, x: number, y: number): string {
  const own = look.icon !== undefined ? iconMarkup(look.icon) : undefined;
  if (own) return markup(own, size, color, x, y);
  const a = look.actor;
  if (a && !a.missing && (n.node === "step" || n.node === "state")) {
    const comp = findComponent(c.doc, a.path);
    const type = comp?.type !== undefined ? lookupType(comp.type) : undefined;
    // A product's logo keeps its own colours.
    if (comp && comp.icon === undefined && type?.logo !== undefined && c.logos?.[type.logo])
      return componentIconSvg(comp, size, x, y, c.dark, c.logos);
    const glyph = (comp?.icon !== undefined ? iconMarkup(comp.icon) : undefined) ?? (type ? GLYPHS[type.glyph] : undefined);
    if (glyph) return markup(glyph, size, color, x, y);
  }
  return markup(kindMarkup(n.node), size, color, x, y);
}

/** Up to two lines of a name, the second cut to fit. */
function twoLines(s: string, width: number, char: number): string[] {
  const max = Math.max(4, Math.floor(width / char));
  if (s.length <= max) return [s];
  let cut = s.lastIndexOf(" ", max);
  if (cut < max * 0.4) cut = max;
  return [s.slice(0, cut).trimEnd(), fit(s.slice(cut).trimStart(), width, char)];
}

function flowNodeSvg(c: Ctx, n: FlowNodeDecl, b: Box, look: NodeLook, number: number | undefined): string {
  const { P } = c;
  const color = displayColor(look.color ?? P.fallback, c.dark);
  const label = flowLabel(n);
  let s = "";
  /** Tile, component name, name and details, in a row from `x`. */
  const content = (x: number, tile: number, radius: number, tint: number, icon: number, right: number) => {
    const cy = b.y + b.h / 2;
    s += `<rect x="${x}" y="${cy - tile / 2}" width="${tile}" height="${tile}" rx="${radius}" fill="${mix(color, P.surface, tint)}"/>`;
    s += markSvg(c, n, look, color, icon, x + (tile - icon) / 2, cy - icon / 2);
    const tx = x + tile + 10;
    const width = b.x + b.w - right - tx;
    const actor = look.actor?.name;
    const names = twoLines(label, width, 6.9);
    const desc = n.desc && n.node === "step" ? twoLines(n.desc, width, 5.9) : [];
    const height = (actor ? 14 : 0) + names.length * 17 + (desc.length ? 2 + desc.length * 14 : 0);
    let y = cy - height / 2;
    if (actor) {
      s += text(tx, y + 10.5, fit(actor, width, 5.9), 10.5, look.actor?.missing ? P.danger : mix(color, P.ink, 0.72), ` font-weight="600" letter-spacing="0.2"`);
      y += 14;
    }
    for (const line of names) {
      s += text(tx, y + 13, line, 13, P.ink, ` font-weight="600"`);
      y += 17;
    }
    if (desc.length) y += 2;
    for (const line of desc) {
      s += text(tx, y + 10.5, line, 11, P.ink2);
      y += 14;
    }
  };
  switch (n.node) {
    case "start":
    case "end": {
      const start = n.node === "start";
      const fg = start ? P.ground : P.ink;
      if (start) s += `<rect x="${b.x - 3}" y="${b.y - 3}" width="${b.w + 6}" height="${b.h + 6}" rx="${b.h / 2 + 3}" fill="${color}" fill-opacity="0.3"/>`;
      s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.h / 2}" fill="${start ? P.ink : P.surface}" stroke="${start ? P.ink : P.ink2}" stroke-width="1.5"/>`;
      const shown = fit(label, b.w - 48, 7.2);
      const tw = shown.length * 7.2;
      const x = b.x + (b.w - tw - 22) / 2;
      s += markSvg(c, n, start && n.color === undefined ? {} : look, n.color !== undefined ? color : fg, 15, x, b.y + b.h / 2 - 7.5);
      s += text(x + 22, b.y + b.h / 2 + 4.5, shown, 13, fg, ` font-weight="600"`);
      break;
    }
    case "note": {
      s += `<path d="M${b.x + 3} ${b.y} H${b.x + b.w - 12} Q${b.x + b.w} ${b.y} ${b.x + b.w} ${b.y + 12} V${b.y + b.h - 12} Q${b.x + b.w} ${b.y + b.h} ${b.x + b.w - 12} ${b.y + b.h} H${b.x + 12} Q${b.x} ${b.y + b.h} ${b.x} ${b.y + b.h - 12} V${b.y + 3} Q${b.x} ${b.y} ${b.x + 3} ${b.y} Z" fill="${mix(P.warn, P.surface, 0.09)}" stroke="${mix(P.warn, P.line2, 0.45)}" stroke-dasharray="4 3"/>`;
      s += markup(kindMarkup("note"), 14, mix(P.warn, P.ink3, 0.7), b.x + 12, b.y + 12);
      noteLines(n).forEach((line, i) => {
        s += text(b.x + 33, b.y + 23 + i * 18, line, 12, P.ink2);
      });
      break;
    }
    case "decision": {
      const t = DECISION_TIP;
      s += `<path d="M${b.x + t} ${b.y + 1} H${b.x + b.w - t} L${b.x + b.w - 1} ${b.y + b.h / 2} L${b.x + b.w - t} ${b.y + b.h - 1} H${b.x + t} L${b.x + 1} ${b.y + b.h / 2} Z" fill="${mix(color, P.surface, 0.09)}" stroke="${mix(color, P.line2, 0.55)}" stroke-width="1.5" stroke-linejoin="round"/>`;
      content(b.x + 26, 30, 15, 0.18, 16, 26);
      break;
    }
    case "state": {
      s += `<rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="${b.h / 2 + 4}" fill="${color}" fill-opacity="0.12"/>`;
      s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.h / 2}" fill="${mix(color, P.surface, 0.1)}" stroke="${mix(color, P.line2, 0.6)}" stroke-width="1.5"/>`;
      content(b.x + 12, 36, 18, 0.2, 18, 18);
      break;
    }
    default: {
      s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="${mix(color, P.surface, 0.05)}" stroke="${mix(color, P.line, 0.3)}"/>`;
      content(b.x + 12, 36, 9, 0.14, 20, 12);
    }
  }
  if (number !== undefined && n.node !== "start" && n.node !== "end") {
    const label = String(number);
    const w = Math.max(19, label.length * 6.2 + 10);
    s += `<rect x="${b.x - 8}" y="${b.y - 8}" width="${w}" height="19" rx="9.5" fill="${P.surface}" stroke="${mix(color, P.line2, 0.4)}"/>`;
    s += text(b.x - 8 + w / 2, b.y + 5, label, 10, mix(color, P.ink, 0.7), ` font-weight="700" text-anchor="middle"`);
  }
  return s;
}

function flowSvg(c: Ctx, flow: FlowNode): { body: string; w: number; h: number } {
  const { P } = c;
  const L = layoutFlow(flow, viewPositions(c.doc, flow.id));
  const routes = routeFlow(flow, L.boxes);
  const cast = flowCast(c.doc, flow);
  const numbers = flowNumbers(flow);
  const bounds = flowBounds(L, routes);
  const known = (id: string) => {
    const actor = flowNodeOf(flow, id)?.actor;
    return !actor || findComponent(c.doc, actor) !== undefined;
  };
  let s = "";
  for (const g of L.groups) {
    s += `<rect x="${g.box.x}" y="${g.box.y}" width="${g.box.w}" height="${g.box.h}" rx="16" fill="${mix(P.ink, P.ground, 0.025)}" stroke="${P.line2}" stroke-width="1.5" stroke-dasharray="6 5"/>`;
    s += text(g.box.x + 16, g.box.y + 22, fit((g.name ?? g.id).toUpperCase(), g.box.w - 32, 7.6), 11, P.ink2, ` font-weight="700" letter-spacing="0.7"`);
  }
  for (const r of routes) {
    const e = flow.edges[r.index]!;
    const h = edgeHandoff(c.doc.connections, flow, e);
    const warned = h !== null && h.connection < 0 && flowNodeOf(flow, e.to)?.node !== "end" && known(e.from) && known(e.to);
    const stroke = warned ? P.warn : e.arrow === "--" ? P.line2 : h ? P.ink2 : P.edge;
    const width = e.arrow === "~>" ? 2.4 : e.arrow === "--" ? 1.4 : h ? 2 : 1.6;
    const dash = e.arrow === "-->" ? "6 5" : e.arrow === "~>" ? "1 6" : e.arrow === "--" ? "3 4" : "";
    s += `<path d="${r.d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    if (r.head) {
      const [tip, l, rt] = r.head;
      s +=
        e.arrow === "-->"
          ? `<polyline points="${[l, tip, rt].map((p) => p.join(",")).join(" ")}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<polygon points="${[tip, l, rt].map((p) => p.join(",")).join(" ")}" fill="${stroke}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
  }
  for (const n of flow.nodes) {
    const b = L.boxes.get(n.id);
    if (b) s += flowNodeSvg(c, n, b, nodeLook(n, cast), numbers.get(n.id));
  }
  // Chips last, over the lines and clear of the cards.
  for (const r of routes) {
    if (!r.chip) continue;
    const e = flow.edges[r.index]!;
    const { x, y, w, h } = r.chip;
    s += `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${P.surface}" stroke="${P.line2}"/>`;
    const bolt = e.arrow === "~>";
    const type = e.type ? `${e.type}${e.label ? " · " : ""}` : "";
    const tx = x - w / 2 + 9 + (bolt ? 13 : 0);
    if (bolt) s += markup(kindMarkup("step"), 10, P.ink3, x - w / 2 + 8, y - 5);
    s += `<text x="${tx}" y="${y + 3.8}" font-family='${SANS_FONT}' font-size="11" font-weight="500" fill="${P.ink2}">${type ? `<tspan fill="${P.ink3}">${esc(type)}</tspan>` : ""}${esc(e.label ?? "")}</text>`;
  }
  const pad = 12;
  return {
    body: `<g transform="translate(${pad - bounds.x} ${pad - bounds.y})">${s}</g>`,
    w: bounds.w + pad * 2,
    h: bounds.h + pad * 2,
  };
}

/* ---------------------------------------------------------- Data model */

function modelSvg(c: Ctx, m: ModelNode): { body: string; w: number; h: number } {
  const L = layoutModel(m, viewPositions(c.doc, m.id));
  const { P } = c;
  let s = "";
  for (const r of L.refs) {
    const crow = (p: { x: number; y: number; dir: 1 | -1 }) =>
      `M${p.x} ${p.y - 6} L${p.x + p.dir * 10} ${p.y} L${p.x} ${p.y + 6} M${p.x + p.dir * 12} ${p.y - 6} V${p.y + 6}`;
    const bar = (p: { x: number; y: number; dir: 1 | -1 }) => `M${p.x + p.dir * 6} ${p.y - 6} V${p.y + 6} M${p.x + p.dir * 10} ${p.y - 6} V${p.y + 6}`;
    s += `<path d="${r.d} ${crow(r.many)} ${bar(r.one)}" fill="none" stroke="${P.ink2}" stroke-width="1.4"/>`;
  }
  for (const e of m.entities) {
    const b = L.boxes.get(e.id)!;
    s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${P.surface}" stroke="${P.line2}"/>`;
    s += `<path d="M${b.x} ${b.y + ENTITY_HEAD} V${b.y + 8} Q${b.x} ${b.y} ${b.x + 8} ${b.y} H${b.x + b.w - 8} Q${b.x + b.w} ${b.y} ${b.x + b.w} ${b.y + 8} V${b.y + ENTITY_HEAD} Z" fill="${P.surface2}"/>`;
    s += `<line x1="${b.x}" x2="${b.x + b.w}" y1="${b.y + ENTITY_HEAD}" y2="${b.y + ENTITY_HEAD}" stroke="${P.line}"/>`;
    s += text(b.x + 12, b.y + 21, fit(e.name ?? e.id, b.w - 24, 7.4), 13, P.ink, ` font-weight="600"`);
    e.fields.forEach((f, i) => {
      const y = b.y + ENTITY_HEAD + i * FIELD_ROW + FIELD_ROW / 2 + 4;
      let tag = f.pk ? "PK" : f.ref ? "FK" : f.unique ? "UQ" : "";
      if (f.pk && f.ref) tag = "PK FK";
      s += `<text x="${b.x + 12}" y="${y}" font-family='${MONO_FONT}' font-size="11" fill="${P.ink}"${f.pk ? ` font-weight="700"` : ""}>${esc(f.name)}${f.optional ? `<tspan fill="${P.ink3}">?</tspan>` : ""}</text>`;
      if (tag) s += text(b.x + 18 + (f.name.length + (f.optional ? 1 : 0)) * 6.8, y, tag, 9, f.pk ? c.accent : P.ink2, ` font-weight="700"`);
      s += `<text x="${b.x + b.w - 12}" y="${y}" text-anchor="end" font-family='${MONO_FONT}' font-size="11" fill="${P.ink3}">${esc(f.type)}</text>`;
    });
  }
  if (m.on) s += text(32, 18, `Model of ${findComponent(c.doc, m.on)?.name ?? pathToString(m.on)}`, 11, P.ink3);
  return { body: s, w: L.width, h: L.height };
}

/* ---------------------------------------------------------------- Entry */

const KIND_TITLES = { flow: "Flow", entities: "Data model" } as const;

/**
 * One view of a document as a standalone SVG. An unknown view id, or a
 * document that doesn't parse, draws a small notice instead.
 */
export function renderViewSvg(source: string, viewId: string, opts: ViewRenderOptions = {}): string {
  const theme = opts.theme === "dark" ? "dark" : "light";
  const P = PALETTES[theme];
  const background = opts.background ?? true;
  const showTitle = opts.showTitle ?? true;
  const notice = (msg: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="80" viewBox="0 0 360 80">${background ? `<rect width="360" height="80" rx="8" fill="${P.ground}" stroke="${P.line}"/>` : ""}${text(180, 45, msg, 13, P.ink2, ` text-anchor="middle"`)}</svg>`;
  let doc: ArchDoc;
  try {
    const parsed = parse(source);
    if (parsed.diagnostics.some((d) => d.code === "E001")) return notice("Invalid document");
    doc = parsed.doc;
  } catch {
    return notice("Invalid document");
  }
  const ref = findView(doc, viewId);
  if (!ref) return notice(`No view '${viewId}' in this document`);
  const c: Ctx = { P, dark: theme === "dark", accent: ACCENT[theme], doc, ...(opts.logos ? { logos: opts.logos } : {}) };
  const drawn = ref.kind === "flow" ? flowSvg(c, ref.node as FlowNode) : modelSvg(c, ref.node as ModelNode);
  const top = showTitle ? TITLE_H : PAD;
  const w = Math.ceil(drawn.w + PAD * 2);
  const h = Math.ceil(drawn.h + top + PAD);
  const name = ref.node.name ?? ref.node.id;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<title>${esc(`${name} · ${doc.title}`)}</title>` +
    (background ? `<rect width="${w}" height="${h}" rx="8" fill="${P.ground}"/>` : "") +
    (showTitle
      ? text(PAD + 8, 28, name, 16, P.ink, ` font-weight="700"`) +
        text(PAD + 16 + name.length * 9.2, 28, `${KIND_TITLES[ref.kind]} · ${doc.title}`, 12, P.ink3)
      : "") +
    `<g transform="translate(${PAD} ${top})">${drawn.body}</g>` +
    `</svg>`
  );
}
