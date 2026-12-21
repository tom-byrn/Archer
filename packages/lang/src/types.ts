// Core AST and diagnostic types for Archer. See docs/language-spec.md.

export interface Pos {
  /** 1-based line */
  line: number;
  /** 1-based column */
  col: number;
  /** 0-based offset into the source */
  offset: number;
}

export interface Span {
  start: Pos;
  end: Pos;
}

export type PayloadFormat = "json" | "yaml" | "table" | "markdown";
export const PAYLOAD_FORMATS: readonly PayloadFormat[] = [
  "json",
  "yaml",
  "table",
  "markdown",
];

/** Payloads attach to components and to connections alike. */
export interface PayloadNode {
  kind: "payload";
  name: string;
  format: PayloadFormat;
  /** Dedented content, no leading/trailing blank line. */
  content: string;
  span: Span;
}

export interface ComponentNode {
  kind: "component";
  id: string;
  /** Display name; defaults to id when absent. */
  name?: string;
  /** Type tag without the leading `@`, e.g. "aws.s3". */
  type?: string;
  /**
   * How the canvas draws it, e.g. "cylinder" (see SHAPES). Kept as written:
   * a name the language doesn't know is a warning, drawn as a box.
   */
  shape?: string;
  /**
   * The icon it shows, by name (a Phosphor icon, `@archer/catalog/icons`),
   * instead of its type's glyph or logo. Kept as written: a name the tools
   * don't know is a warning, drawn as if there were none. Without one, an
   * untyped component shows no icon.
   */
  icon?: string;
  /**
   * Its own color, instead of its type's: a palette name (`COLORS`, e.g.
   * "blue") or "#rrggbb". Kept as written: one the language doesn't know is a
   * warning, drawn as if there were none.
   */
  color?: string;
  desc?: string;
  /**
   * Where this component lives in code, one entry per `src` line in the order
   * written: repo-relative paths to a file or a folder (e.g.
   * `apps/api/src/billing`) or URLs. Lets agents and humans jump from the
   * diagram to the implementation. Absent, never empty, when there are none.
   */
  src?: string[];
  payloads: PayloadNode[];
  /**
   * The file its inside lives in (`use "./billing/billing.arch"`, relative to
   * the file that says so): its components, planes, the connections between
   * them and the views about them are that file's (spec §2.2). In a file on
   * disk such a component declares nothing inside itself; in a document put
   * together from its files (files.ts) the contents are filled in and `use`
   * remembers where they go back to.
   */
  use?: string;
  /**
   * Written `import "<file>" as <id>`: the shorthand for a component whose
   * whole definition, its display name included, comes from the file. Only
   * meaningful with `use`.
   */
  imported?: boolean;
  /**
   * The plane it sits on: the id of one of its scope's planes (the document's
   * top-level `planes`, or its parent component's). Absent when it sits on no
   * plane. Planes aren't part of paths, so this never changes its path.
   */
  plane?: string;
  /** Nested components: its own canvas, which the editor opens by drilling in. */
  children: ComponentNode[];
  /** The planes on that canvas. */
  planes: PlaneNode[];
  span: Span;
}

/**
 * A plane: a titled region of the canvas that components (and smaller planes)
 * sit on — "Frontend", "Backend", a VPC. It groups things for the reader and
 * nothing more: it is no component's parent, never part of a path, and never
 * a connection's endpoint. Its id shares a namespace with the components of
 * its scope, and `path + id` keys its layout entry.
 */
export interface PlaneNode {
  kind: "plane";
  id: string;
  /** Display name; defaults to id when absent. */
  name?: string;
  /** Type tag without the leading `@`, for its icon and tint, e.g. "aws.vpc". */
  type?: string;
  desc?: string;
  /** The plane it sits on, by id in the same scope; absent at the top of the scope. */
  plane?: string;
  span: Span;
}

/** Anything declared in a scope: a component or a plane. */
export type ItemNode = ComponentNode | PlaneNode;

export type Arrow = "->" | "<->" | "--";

export interface ConnectionNode {
  kind: "connection";
  /** Dot-path segments from the root, e.g. ["backend", "api"]. */
  source: string[];
  target: string[];
  arrow: Arrow;
  type?: string;
  label?: string;
  /**
   * Structured data on the edge — a message schema on a queue, a request
   * shape on an http call. Same block syntax and validation as component
   * payloads; empty for the common one-line connection.
   */
  payloads: PayloadNode[];
  span: Span;
}

/**
 * Where a component or plane sits on its canvas. `path` is a component's
 * dot-path, or a plane's: its scope's path plus its id. `at` is relative to
 * the plane it sits on (else to its canvas), `size` in grid cells.
 */
export interface LayoutEntry {
  kind: "layout-entry";
  path: string[];
  at?: [number, number];
  size?: [number, number];
  span: Span;
}

/* ------------------------------------------------------------ Flows (§6.1) */

/**
 * What a flow's node is: what sets it off (`start`), something a component
 * does (`step`), a question with several answers (`decision`), where things
 * rest until something happens (`state`), an outcome (`end`), or a remark
 * (`note`).
 */
export type FlowNodeKind = "start" | "step" | "decision" | "state" | "end" | "note";
export const FLOW_NODE_KINDS: readonly FlowNodeKind[] = ["start", "step", "decision", "state", "end", "note"];

/**
 * How one node leads to another: `->` then (a call, when it crosses to
 * another component), `-->` back with an answer (a reply), `~>` without
 * waiting (an event, a queued job), `--` tied to it but never followed (a
 * note's tether).
 */
export type FlowArrow = "->" | "-->" | "~>" | "--";
export const FLOW_ARROWS: readonly FlowArrow[] = ["->", "-->", "~>", "--"];

/** A node of a flow, done by (or resting in) the component it names (`in api`). */
export interface FlowNodeDecl {
  kind: "flow-node";
  node: FlowNodeKind;
  id: string;
  /** What it says on the canvas; defaults to the id. A note's text. */
  name?: string;
  /** `in <path>`: the component that does it. Its icon and color are the node's. */
  actor?: string[];
  /** The group it sits in, by id; absent outside every group. */
  group?: string;
  desc?: string;
  /** Its own icon, instead of its component's (as on a component, §3.3). */
  icon?: string;
  /** Its own color, instead of its component's: a palette name or "#rrggbb". */
  color?: string;
  span: Span;
}

/** `a -> b @http : "POST /orders"`: what happens next, and what carries it. */
export interface FlowEdgeDecl {
  kind: "flow-edge";
  from: string;
  to: string;
  arrow: FlowArrow;
  /** Connection type tag without `@`, e.g. "http". */
  type?: string;
  label?: string;
  span: Span;
}

/** `group retry "Retry three times" { … }`: a titled part of a flow, for readers. */
export interface FlowGroupDecl {
  kind: "flow-group";
  id: string;
  name?: string;
  span: Span;
}

/**
 * A flow: what happens, step by step, for one scenario — who does what, what
 * is decided, where things wait and how it ends. One kind of diagram for
 * what used to be sequences, activity flows and state machines. Nodes name
 * the components that do them, so a flow can't drift from the architecture.
 */
export interface FlowNode {
  kind: "flow";
  id: string;
  /** Display name; defaults to id when absent. */
  name?: string;
  /** In document order; a group's nodes are together. */
  nodes: FlowNodeDecl[];
  groups: FlowGroupDecl[];
  edges: FlowEdgeDecl[];
  span: Span;
}

/* --------------------------------------------------------- Data models (§6.2) */

export interface EntityField {
  name: string;
  /** As written: an identifier (`uuid`) or a quoted string (`"varchar(255)"`). */
  type: string;
  pk?: true;
  unique?: true;
  optional?: true;
  /** `-> link` or `-> link.id`: a reference to another entity of the same model. */
  ref?: { entity: string; field?: string };
}

export interface EntityDecl {
  kind: "entity";
  id: string;
  name?: string;
  fields: EntityField[];
  span: Span;
}

/** The entities a store (`on db`) holds and how they relate. */
export interface ModelNode {
  kind: "model";
  id: string;
  name?: string;
  on?: string[];
  entities: EntityDecl[];
  span: Span;
}

/** Every kind of view (diagram) a document can hold besides its architecture. */
export type ViewKind = "flow" | "entities";
export type ViewNode = FlowNode | ModelNode;

/**
 * Where a node of a flow or an entity of a data model sits in its view's
 * diagram, when someone placed it (`view <id> { <node>: { at: [x, y] } }` in
 * the layout block). Presentation only, like component layout.
 */
export interface ViewLayoutEntry {
  kind: "view-layout";
  view: string;
  node: string;
  /** Its top-left corner, in the grid cells of the view's diagram (20px). */
  at: [number, number];
  span: Span;
}

export interface ArchDoc {
  kind: "doc";
  title: string;
  /** Spec version, e.g. "0.2". */
  version: string;
  /** Top-level components. */
  components: ComponentNode[];
  /** Top-level planes. */
  planes: PlaneNode[];
  connections: ConnectionNode[];
  /** Flows, in document order (the order the switcher lists them). */
  flows: FlowNode[];
  /** Data models (`entities` blocks), in document order. */
  models: ModelNode[];
  layout: LayoutEntry[];
  /** Placed nodes of views (machine-managed, like `layout`). */
  viewLayout: ViewLayoutEntry[];
}

export type Severity = "error" | "warning";

export interface Diagnostic {
  /** e.g. "E001", "E101", "W301" — see spec §8. */
  code: string;
  message: string;
  severity: Severity;
  span?: Span;
}

export interface ParseResult {
  /** Best-effort document — present even when there are errors, unless the header is unusable. */
  doc: ArchDoc;
  diagnostics: Diagnostic[];
}

export const pathToString = (path: readonly string[]): string => path.join(".");
