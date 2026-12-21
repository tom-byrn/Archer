import { lookupType } from "@archer/catalog";
import { iconMarkup } from "@archer/catalog/icons";
import {
  COLOR_HEX,
  findComponent,
  pathToString,
  resolveColor,
  type ArchDoc,
  type FlowNode,
  type FlowNodeDecl,
  type FlowNodeKind,
} from "@archer/lang";

/**
 * How a flow's nodes look (spec §6.1): each carries the icon and colour of
 * the component that does it, so who does what reads at a glance without
 * swimlanes. Pure, shared by the canvas and the SVG renderer.
 *
 * A component keeps its own colour, else its technology's brand colour. The
 * vendor-neutral building blocks all share one slate, which would make every
 * card look alike, so those (and untyped components) take a colour from
 * `CAST_COLORS` instead, in the order they first appear in the flow.
 */

/** A component taking part in a flow. */
export interface Actor {
  /** Its dot path. */
  key: string;
  path: string[];
  name: string;
  /** Its type tag, for its logo or glyph. */
  tag?: string;
  /** A custom type's glyph. */
  glyph?: string;
  /** Its own icon. */
  icon?: string;
  /** #rrggbb. */
  color: string;
  /** The path names no component (E101). */
  missing?: boolean;
}

const NEUTRAL = "#64748b";

/** Colours for components with none of their own: far apart, and none of them red (red reads as failure). */
export const CAST_COLORS: readonly string[] = [
  COLOR_HEX.blue,
  COLOR_HEX.violet,
  COLOR_HEX.emerald,
  COLOR_HEX.amber,
  COLOR_HEX.pink,
  COLOR_HEX.cyan,
  COLOR_HEX.orange,
  COLOR_HEX.indigo,
  COLOR_HEX.teal,
  COLOR_HEX.fuchsia,
  COLOR_HEX.lime,
  COLOR_HEX.sky,
];

export type ResolveType = (tag: string) => { color: string; glyph: string } | undefined;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Black, white and greys say nothing apart: a card tinted with one looks like every other. */
const colourless = (hex: string): boolean => {
  const [r, g, b] = rgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b) < 48;
};
const hue = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const near = (a: string, b: string): boolean => {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d) < 28;
};

/** The components of a flow, in the order they first do something. */
export function flowCast(doc: ArchDoc, flow: FlowNode, resolveType?: ResolveType): Actor[] {
  const out: (Omit<Actor, "color"> & { color?: string })[] = [];
  const seen = new Set<string>();
  for (const n of flow.nodes) {
    if (!n.actor) continue;
    const key = pathToString(n.actor);
    if (seen.has(key)) continue;
    seen.add(key);
    const c = findComponent(doc, n.actor);
    if (!c) {
      out.push({ key, path: n.actor, name: key, color: NEUTRAL, missing: true });
      continue;
    }
    const custom = c.type !== undefined ? resolveType?.(c.type) : undefined;
    const type = custom ?? lookupType(c.type);
    const own = resolveColor(c.color);
    const brand = type && type.color.toLowerCase() !== NEUTRAL && !colourless(type.color) ? type.color : undefined;
    const color = own ?? brand;
    out.push({
      key,
      path: n.actor,
      name: c.name ?? c.id,
      ...(c.type !== undefined ? { tag: c.type } : {}),
      ...(custom ? { glyph: custom.glyph } : {}),
      ...(c.icon !== undefined ? { icon: c.icon } : {}),
      ...(color !== undefined ? { color } : {}),
    });
  }
  // The rest take the palette in turn, passing over what would look like a colour already in use.
  const used = out.flatMap((a) => (a.color !== undefined && !a.missing ? [a.color] : []));
  let next = 0;
  return out.map((a): Actor => {
    if (a.color !== undefined) return { ...a, color: a.color };
    let color = CAST_COLORS[next % CAST_COLORS.length]!;
    for (let i = 0; i < CAST_COLORS.length; i++) {
      const candidate = CAST_COLORS[(next + i) % CAST_COLORS.length]!;
      if (!used.some((u) => near(u, candidate))) {
        color = candidate;
        next += i;
        break;
      }
    }
    next++;
    used.push(color);
    return { ...a, color };
  });
}

export interface NodeLook {
  actor?: Actor;
  /** #rrggbb: the node's own colour, else its component's; none for a node nobody does. */
  color?: string;
  /** The node's own icon. */
  icon?: string;
}

export function nodeLook(n: FlowNodeDecl, cast: readonly Actor[]): NodeLook {
  const actor = n.actor ? cast.find((a) => a.key === pathToString(n.actor!)) : undefined;
  const color = resolveColor(n.color) ?? actor?.color;
  return {
    ...(actor ? { actor } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(n.icon !== undefined ? { icon: n.icon } : {}),
  };
}

const PLAY =
  '<path fill="currentColor" d="M240,128a15.74,15.74,0,0,1-7.6,13.51L88.32,229.65a16,16,0,0,1-16.2.3A15.86,15.86,0,0,1,64,216.13V39.87a15.86,15.86,0,0,1,8.12-13.82,16,16,0,0,1,16.2.3L232.4,114.49A15.74,15.74,0,0,1,240,128Z"/>';

/** What each kind shows when a node has no icon of its own and no component's: catalog icon names. */
const KIND_ICONS: Record<FlowNodeKind, string | null> = {
  start: null,
  step: "lightning",
  decision: "arrows_split",
  state: "circle_dashed",
  end: "flag_checkered",
  note: "note",
};

/** A kind's mark, as SVG inner markup for the glyph view box (currentColor). */
export const kindMarkup = (kind: FlowNodeKind): string => {
  const name = KIND_ICONS[kind];
  return (name ? iconMarkup(name) : undefined) ?? PLAY;
};
