import type { Shape } from "@archer/lang";

// What the landing page draws in its margins, outside the ruled column
// (components/landing/Margins.tsx): small architectures in outline, each
// wired to the joint where a band's rule meets the column's side rule. Data
// only, so test/landingMargins.test.ts can hold it to the page's rules.

export type MarginSide = "t" | "r" | "b" | "l";

/**
 * A drawing off one joint. Coordinates are in pixels from the joint: `u` away
 * from the column, whichever side it is on, and `v` down the page, so one
 * drawing serves either margin. Nodes are placed by their centre; a box can
 * carry a catalog glyph, the other shapes say what they are.
 */
export interface MarginArt {
  nodes: Record<string, { shape: Shape; u: number; v: number; w?: number; h?: number; glyph?: string }>;
  /**
   * Connections, each leaving one node's side for another's, right-angled.
   * `from: "joint"` starts at the diamond. `dashed` is the canvas's async
   * line. Sides are named as on the right margin; the left one mirrors them.
   */
  edges: { from: string; to: string; out: MarginSide; in: MarginSide; dashed?: boolean }[];
}

/** A node's size when the drawing gives none. */
export const MARGIN_NODE = { w: 52, h: 40 };
/** The margins' dot grid, in pixels: every node's centre is on a dot. */
export const MARGIN_CELL = 20;

// Columns of nodes sit 60, 180 and 300 pixels out and rows 100 apart, all on
// the margin's dots. A narrower margin shows fewer columns, so each drawing
// reads from its first column alone.
export const MARGIN_ART = {
  /** A request's way in: someone, their browser, the service behind it and what that keeps. */
  request: {
    nodes: {
      user: { shape: "person", u: 60, v: 100, w: 40, h: 44 },
      web: { shape: "browser", u: 60, v: 200 },
      api: { shape: "box", u: 60, v: 300, glyph: "api" },
      db: { shape: "cylinder", u: 180, v: 300, w: 44, h: 48 },
      queue: { shape: "queue", u: 60, v: 400 },
      worker: { shape: "box", u: 180, v: 400, glyph: "lambda" },
      bucket: { shape: "bucket", u: 300, v: 400, w: 40, h: 44 },
    },
    edges: [
      { from: "joint", to: "user", out: "r", in: "t" },
      { from: "user", to: "web", out: "b", in: "t" },
      { from: "web", to: "api", out: "b", in: "t" },
      { from: "api", to: "db", out: "r", in: "l" },
      { from: "api", to: "queue", out: "b", in: "t", dashed: true },
      { from: "queue", to: "worker", out: "r", in: "l" },
      { from: "worker", to: "bucket", out: "r", in: "l" },
    ],
  },
  /** An agent and what it reaches for: a model, its tools, what it remembers. */
  agent: {
    nodes: {
      agent: { shape: "robot", u: 60, v: 100, w: 44, h: 44 },
      model: { shape: "chip", u: 180, v: 100, w: 48, h: 40 },
      host: { shape: "cloud", u: 300, v: 100, w: 56, h: 40 },
      tools: { shape: "box", u: 60, v: 200, glyph: "wrench" },
      memory: { shape: "cylinder", u: 180, v: 200, w: 44, h: 48 },
      notes: { shape: "document", u: 60, v: 300, w: 40, h: 48 },
    },
    edges: [
      { from: "joint", to: "agent", out: "r", in: "t" },
      { from: "agent", to: "model", out: "r", in: "l" },
      { from: "model", to: "host", out: "r", in: "l", dashed: true },
      { from: "agent", to: "tools", out: "b", in: "t" },
      { from: "tools", to: "memory", out: "r", in: "l" },
      { from: "tools", to: "notes", out: "b", in: "t", dashed: true },
    ],
  },
  /** Code on its way out: the repository, a branch under review, the server it lands on. */
  pipeline: {
    nodes: {
      repo: { shape: "folder", u: 60, v: 100, w: 48, h: 40 },
      branch: { shape: "box", u: 60, v: 200, glyph: "branch" },
      review: { shape: "chat", u: 180, v: 200, w: 48, h: 40 },
      server: { shape: "server", u: 60, v: 300, w: 48, h: 40 },
      cloud: { shape: "cloud", u: 180, v: 300, w: 56, h: 40 },
    },
    edges: [
      { from: "joint", to: "repo", out: "r", in: "t" },
      { from: "repo", to: "branch", out: "b", in: "t" },
      { from: "branch", to: "review", out: "r", in: "l", dashed: true },
      { from: "branch", to: "server", out: "b", in: "t" },
      { from: "server", to: "cloud", out: "r", in: "l" },
    ],
  },
  /** Data moving: a service, its database and tables, and events going off to a function and a bucket. */
  data: {
    nodes: {
      service: { shape: "hexagon", u: 60, v: 100 },
      db: { shape: "cylinder", u: 60, v: 200, w: 44, h: 48 },
      table: { shape: "table", u: 60, v: 300 },
      queue: { shape: "queue", u: 180, v: 100 },
      fn: { shape: "box", u: 180, v: 200, glyph: "lambda" },
      bucket: { shape: "bucket", u: 180, v: 300, w: 40, h: 44 },
    },
    edges: [
      { from: "joint", to: "service", out: "r", in: "t" },
      { from: "service", to: "db", out: "b", in: "t" },
      { from: "db", to: "table", out: "b", in: "t" },
      { from: "service", to: "queue", out: "r", in: "l", dashed: true },
      { from: "queue", to: "fn", out: "b", in: "t" },
      { from: "fn", to: "bucket", out: "b", in: "t" },
    ],
  },
  /** One service on the rule, its store under it and a cache beside it. */
  store: {
    nodes: {
      service: { shape: "hexagon", u: 60, v: 0 },
      db: { shape: "cylinder", u: 60, v: 100, w: 44, h: 48 },
      cache: { shape: "memory", u: 180, v: 0 },
    },
    edges: [
      { from: "joint", to: "service", out: "r", in: "l" },
      { from: "service", to: "db", out: "b", in: "t" },
      { from: "service", to: "cache", out: "r", in: "l", dashed: true },
    ],
  },
  /** Events on a queue, and the two functions that take them. */
  events: {
    nodes: {
      queue: { shape: "queue", u: 60, v: 0 },
      first: { shape: "box", u: 180, v: -60, glyph: "lambda" },
      second: { shape: "box", u: 180, v: 60, glyph: "lambda" },
    },
    edges: [
      { from: "joint", to: "queue", out: "r", in: "l" },
      { from: "queue", to: "first", out: "r", in: "l", dashed: true },
      { from: "queue", to: "second", out: "r", in: "l", dashed: true },
    ],
  },
  /** The edge of a system: a gateway, what guards it and the cloud beyond. */
  edge: {
    nodes: {
      gateway: { shape: "diamond", u: 60, v: 0, w: 48, h: 48 },
      guard: { shape: "shield", u: 60, v: -100, w: 40, h: 44 },
      cloud: { shape: "cloud", u: 180, v: 0, w: 56, h: 40 },
    },
    edges: [
      { from: "joint", to: "gateway", out: "r", in: "l" },
      { from: "guard", to: "gateway", out: "b", in: "t" },
      { from: "gateway", to: "cloud", out: "r", in: "l" },
    ],
  },
  /** A repository, the conversation about it and what it builds. */
  review: {
    nodes: {
      repo: { shape: "folder", u: 60, v: 0, w: 48, h: 40 },
      talk: { shape: "chat", u: 60, v: -100, w: 48, h: 40 },
      build: { shape: "stack", u: 180, v: 0, w: 48, h: 40 },
    },
    edges: [
      { from: "joint", to: "repo", out: "r", in: "l" },
      { from: "repo", to: "talk", out: "t", in: "b", dashed: true },
      { from: "repo", to: "build", out: "r", in: "l" },
    ],
  },
  /** A lookup: search over a table. */
  lookup: {
    nodes: {
      search: { shape: "search", u: 60, v: 0, w: 44, h: 44 },
      table: { shape: "table", u: 60, v: -100 },
    },
    edges: [
      { from: "joint", to: "search", out: "r", in: "l" },
      { from: "search", to: "table", out: "t", in: "b" },
    ],
  },
  /** Something watched: a gauge, and the bell it rings. */
  watch: {
    nodes: {
      gauge: { shape: "gauge", u: 60, v: 0, w: 48, h: 40 },
      bell: { shape: "bell", u: 60, v: 100, w: 40, h: 44 },
    },
    edges: [
      { from: "joint", to: "gauge", out: "r", in: "l" },
      { from: "gauge", to: "bell", out: "b", in: "t", dashed: true },
    ],
  },
  /** One component on the rule. */
  module: {
    nodes: { module: { shape: "module", u: 60, v: 0 } },
    edges: [{ from: "joint", to: "module", out: "r", in: "l" }],
  },
  cube: {
    nodes: { cube: { shape: "cube", u: 60, v: 0, w: 44, h: 44 } },
    edges: [{ from: "joint", to: "cube", out: "r", in: "l" }],
  },
} satisfies Record<string, MarginArt>;

export type MarginArtName = keyof typeof MARGIN_ART;

/**
 * Which drawing hangs off each band's rule, by margin. A band is one ruled
 * row of the column, named by its section; every band's rule runs on into
 * both margins, with or without a drawing. The tall drawings run down beside the start of the next
 * band, two of them flanking the first screen; the rest stay by their rule.
 * A rule's two margins never show the same drawing, and neither do a
 * margin's neighbouring rules. Two pairs of rules are close together (the
 * hero's and the clients' strip, the FAQ's and the glyph band's), so those
 * draw on one margin each.
 */
export const MARGIN_BANDS = {
  header: { left: "request", right: "agent" },
  hero: { right: "edge" },
  clients: { left: "store" },
  how: { left: "pipeline", right: "events" },
  product: { left: "review", right: "data" },
  code: { left: "agent", right: "lookup" },
  share: { left: "store", right: "request" },
  agents: { left: "edge", right: "watch" },
  faq: { left: "cube" },
  glyphs: { right: "module" },
  footer: { left: "events", right: "store" },
} satisfies Record<string, { left?: MarginArtName; right?: MarginArtName }>;

/** A band of the landing page that draws in the margins. */
export type MarginBand = keyof typeof MARGIN_BANDS;
