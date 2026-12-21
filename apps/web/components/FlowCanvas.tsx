"use client";

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Edge,
  type EdgeChange,
  type EdgeProps,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import { GLYPH_VIEWBOX } from "@archer/catalog";
import { iconMarkup, isIcon } from "@archer/catalog/icons";
import {
  addFlowEdge,
  addFlowGroup,
  addFlowNode,
  clearViewLayout,
  edgeHandoff,
  flowNext,
  flowNodeOf,
  flowNumbers,
  flowStart,
  pathToString,
  placeViewNodes,
  removeFlowEdge,
  removeFlowGroup,
  removeFlowNodes,
  setFlowGroup,
  setFlowNode,
  viewPositions,
  type ArchDoc,
  type FlowEdgeDecl,
  type FlowNode,
  type FlowNodeDecl,
  type FlowNodeKind,
} from "@archer/lang";
import {
  DECISION_TIP,
  FLOW_CELL,
  flowBounds,
  flowLabel,
  flowNodeSize,
  groupBoxes,
  layoutFlow,
  routeFlow,
  type FlowGroupBox,
  type FlowRoute,
} from "@/lib/flowLayout";
import { flowCast, kindMarkup, nodeLook, type Actor, type NodeLook, type ResolveType } from "@/lib/flowLook";
import type { Box } from "@/lib/graphLayout";
import { walkEdges } from "@/lib/playback";
import { displayColor, useIsDark } from "@/lib/useIsDark";
import { edgeKey, groupKey, keyEdge, keyGroup, keyNode, keyNodes, nodeKey, nodesKey } from "@/lib/viewKeys";
import { CanvasControls } from "./ArchCanvas";
import { FlowPlayBar } from "./PlaybackBar";
import { Glyph } from "./nodes";
import { Button, Icon, cx } from "./ui";
import "./canvas.css";
import "./flow.css";

/**
 * The flow canvas (spec §6.1): one view for what happens, in what order, done
 * by whom. Every node is a card carrying the icon and colour of the component
 * that does it; arrows say how one leads to the next (then, reply, async).
 *
 * It is the code drawn, and it edits the code: drag nodes about (their
 * positions go in the layout block), pull an arrow out of a node onto another
 * or onto empty canvas for a new step, double-click to rename, + for the next
 * step. Play walks it from its start, asking which way at every fork.
 */

type MutateWith = <T>(fn: (d: ArchDoc) => { doc: ArchDoc; value: T }) => T | undefined;

export interface FlowWalk {
  /** Node ids stepped through so far; the last is the current one. */
  path: string[];
  playing: boolean;
}

export interface FlowCanvasProps {
  doc: ArchDoc;
  flow: FlowNode;
  /** A view selection key (lib/viewKeys.ts). */
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** Absent: nothing edits. */
  mutateWith?: MutateWith;
  readOnly: boolean;
  /** Custom component types, for their colours and glyphs. */
  resolveType?: ResolveType;
  /** In a page that scrolls (the landing sandbox): no pan or zoom, always fitted. */
  embedded?: boolean;
  /** The walk being played, when whoever renders the canvas keeps it (the editor); else the canvas keeps its own. */
  walk?: FlowWalk | null;
  onWalk?: (walk: FlowWalk | null) => void;
}

type StepNode = Node<{ decl: FlowNodeDecl; look: NodeLook }, "flowNode">;
type GroupNode = Node<{ group: string; name?: string }, "flowGroup">;
type FNode = StepNode | GroupNode;
type FEdge = Edge<{ route: FlowRoute; edge: FlowEdgeDecl; handoff: boolean; warned: boolean }, "flowEdge">;

const GROUP_PREFIX = "group:";
const isGroupId = (id: string) => id.startsWith(GROUP_PREFIX);

/** What the nodes and arrows read from the canvas: selection, editing, playback. */
interface View {
  editable: boolean;
  editing: string | null;
  commitName: (id: string, name: string) => void;
  cancelEdit: () => void;
  numbers: ReadonlyMap<string, number>;
  /** Faded: another component is spotlit. */
  dim: (decl: FlowNodeDecl) => boolean;
  /** Playing: where the walk has been, is, and could go next. */
  been: ReadonlySet<string>;
  now: string | null;
  ahead: (id: string) => boolean;
  litEdges: ReadonlySet<number>;
  travel: { index: number; token: string } | null;
  dimEdge: (index: number) => boolean;
  choose: ((index: number) => void) | null;
}

const ViewCtx = createContext<View | null>(null);

/** The least a flow is zoomed to when it opens: its cards still read. */
const READABLE = 0.8;

/** A name as an id: snake_case, at most a few words. */
const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[_0-9]+|_+$/g, "")
    .split("_")
    .slice(0, 4)
    .join("_");

const DEFAULT_NAMES: Record<FlowNodeKind, string | undefined> = {
  start: "Start",
  step: "New step",
  decision: "Which way?",
  state: "New state",
  end: "Done",
  note: "Note",
};

/* ------------------------------------------------------------------ Nodes */

/** A node's icon: its own, else its component's (a step, a state), else its kind's mark. */
function Mark({ decl, look, size, plain }: { decl: FlowNodeDecl; look: NodeLook; size: number; plain?: boolean }) {
  // On a start or an end the icon takes the colour the capsule gives it.
  if (plain)
    return (
      <svg
        width={size}
        height={size}
        viewBox={GLYPH_VIEWBOX}
        aria-hidden
        dangerouslySetInnerHTML={{ __html: iconMarkup(look.icon) ?? kindMarkup(decl.node) }}
      />
    );
  if (isIcon(look.icon)) return <Glyph icon={look.icon} color={look.color} size={size} />;
  const a = look.actor;
  if (a && (a.tag !== undefined || a.icon !== undefined) && (decl.node === "step" || decl.node === "state"))
    return <Glyph tag={a.tag} glyph={a.glyph} icon={a.icon} color={look.color ?? a.color} size={size} />;
  return (
    <svg width={size} height={size} viewBox={GLYPH_VIEWBOX} aria-hidden dangerouslySetInnerHTML={{ __html: kindMarkup(decl.node) }} />
  );
}

/** A node's icon on a small tile of its colour: the card, in a line of text. */
function MiniMark({ decl, look }: { decl: FlowNodeDecl; look: NodeLook }) {
  const color = displayColor(look.color, useIsDark());
  return (
    <span className="flow-tile flow-tile-mini" style={color ? ({ "--c": color } as CSSProperties) : undefined}>
      <Mark decl={decl} look={look} size={13} />
    </span>
  );
}

function Rename({ value, onCommit, onCancel }: { value: string; onCommit: (v: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      defaultValue={value}
      aria-label="Name"
      className="flow-rename nodrag nopan"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          done.current = true;
          onCommit(e.currentTarget.value);
        } else if (e.key === "Escape") {
          done.current = true;
          onCancel();
        }
      }}
      onBlur={(e) => {
        if (!done.current) onCommit(e.currentTarget.value);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

const SIDES = [
  ["t", Position.Top],
  ["r", Position.Right],
  ["b", Position.Bottom],
  ["l", Position.Left],
] as const;

const hexagon = (w: number, h: number) =>
  `M${DECISION_TIP} 1 H${w - DECISION_TIP} L${w - 1} ${h / 2} L${w - DECISION_TIP} ${h - 1} H${DECISION_TIP} L1 ${h / 2} Z`;

const FlowNodeView = memo(function FlowNodeView({ id, data }: NodeProps<StepNode>) {
  const v = useContext(ViewCtx)!;
  const isDark = useIsDark();
  const { decl, look } = data;
  const color = displayColor(look.color, isDark);
  const editing = v.editing === id;
  const label = flowLabel(decl);
  const name = editing ? (
    <Rename value={decl.name ?? ""} onCommit={(value) => v.commitName(id, value)} onCancel={v.cancelEdit} />
  ) : (
    label
  );
  const actor = look.actor;
  const number = v.numbers.get(id);
  const { w, h } = flowNodeSize(decl);
  let body: ReactNode;
  switch (decl.node) {
    case "start":
    case "end":
      body = (
        <div className={cx("flow-node flow-cap", decl.node === "start" ? "flow-start" : "flow-end", decl.color !== undefined && "flow-colored")}>
          <Mark decl={decl} look={look} size={15} plain />
          {editing ? name : <span>{name}</span>}
        </div>
      );
      break;
    case "note":
      body = (
        <div className="flow-node flow-note">
          <Icon.Note className="h-3.5 w-3.5" />
          {editing ? name : <span>{[decl.name, decl.desc].filter(Boolean).join(" · ") || "Note"}</span>}
        </div>
      );
      break;
    case "decision":
      body = (
        <div className="flow-node flow-decision">
          <svg className="flow-plate" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <path d={hexagon(w, h)} />
          </svg>
          <span className="flow-tile">
            <Mark decl={decl} look={look} size={16} />
          </span>
          <div className="flow-text">
            {actor && <p className="flow-actor">{actor.name}</p>}
            <div className="flow-name">{name}</div>
          </div>
        </div>
      );
      break;
    default:
      body = (
        <div className={cx("flow-node", decl.node === "state" ? "flow-state" : "flow-step")}>
          <span className="flow-tile">
            <Mark decl={decl} look={look} size={decl.node === "state" ? 18 : 20} />
          </span>
          <div className="flow-text">
            {actor && <p className="flow-actor">{actor.name}</p>}
            <div className="flow-name">{name}</div>
            {decl.desc && decl.node === "step" && <p className="flow-desc">{decl.desc}</p>}
          </div>
        </div>
      );
  }
  return (
    <div
      className={cx(
        "flow-wrap",
        v.dim(decl) && "flow-dim",
        v.ahead(id) && "flow-ahead",
        v.been.has(id) && "flow-been",
        v.now === id && "flow-now",
      )}
      style={color ? ({ "--c": color } as CSSProperties) : undefined}
      title={[label, actor ? `in ${actor.name}` : null, decl.node !== "note" ? decl.desc : null].filter(Boolean).join("\n")}
    >
      {body}
      {number !== undefined && decl.node !== "start" && decl.node !== "end" && <span className="flow-number">{number}</span>}
      {SIDES.map(([side, position]) => (
        <Handle key={side} id={side} type="source" position={position} className="arch-handle" isConnectable={v.editable} />
      ))}
    </div>
  );
});

const FlowGroupView = memo(function FlowGroupView({ id, data }: NodeProps<GroupNode>) {
  const v = useContext(ViewCtx)!;
  const editing = v.editing === id;
  return (
    <div className="flow-group">
      <span className="flow-group-title">
        {editing ? (
          <Rename value={data.name ?? ""} onCommit={(value) => v.commitName(id, value)} onCancel={v.cancelEdit} />
        ) : (
          data.name ?? data.group
        )}
      </span>
    </div>
  );
});

const nodeTypes = { flowNode: FlowNodeView, flowGroup: FlowGroupView };

/* ----------------------------------------------------------------- Arrows */

const FlowEdgeView = memo(function FlowEdgeView({ data, selected }: EdgeProps<FEdge>) {
  const v = useContext(ViewCtx)!;
  if (!data) return null;
  const { route, edge, handoff, warned } = data;
  const lit = v.litEdges.has(route.index);
  const dim = v.dimEdge(route.index);
  const travelling = v.travel?.index === route.index ? v.travel.token : null;
  const cls = cx(
    "flow-edge",
    edge.arrow === "-->" && "flow-edge-reply",
    edge.arrow === "~>" && "flow-edge-async",
    edge.arrow === "--" && "flow-edge-tie",
    handoff && "flow-edge-handoff",
    warned && "flow-edge-warn",
    selected && "flow-edge-selected",
    lit && "flow-edge-lit",
    dim && "flow-dim",
  );
  const head = route.head;
  const points = head ? (edge.arrow === "-->" ? [head[1], head[0], head[2]] : head).map((p) => p.join(",")).join(" ") : "";
  return (
    <>
      <g className={cls}>
        <path className="flow-edge-hit" d={route.d} />
        <path className="flow-edge-line" d={route.d} />
        {head && (edge.arrow === "-->" ? <polyline className="flow-edge-head" points={points} /> : <polygon className="flow-edge-head" points={points} />)}
        {travelling && (
          <path key={travelling} className="flow-trail" d={route.d} pathLength={1} aria-hidden />
        )}
        {warned && <title>No connection between these two components carries this (W307)</title>}
      </g>
      {route.chip && (
        <EdgeLabelRenderer>
          <div
            data-flow-edge={route.index}
            className={cx(
              "flow-chip nodrag nopan",
              selected && "flow-chip-selected",
              lit && "flow-chip-lit",
              warned && "flow-chip-warn",
              dim && "flow-dim",
            )}
            style={{ left: route.chip.x, top: route.chip.y, minWidth: route.chip.w, padding: "0 7px" }}
            title={warned ? "No connection between these two components carries this (W307)" : undefined}
          >
            {edge.arrow === "~>" && <Icon.Step className="h-2.5 w-2.5 shrink-0" />}
            {edge.type && <span className="flow-chip-type">{edge.type}</span>}
            {edge.type && edge.label && <span className="flow-chip-type">·</span>}
            {edge.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

const edgeTypes = { flowEdge: FlowEdgeView };

/* ------------------------------------------------------------ The canvas */

function ToolButton({ children, onClick, title, disabled }: { children: ReactNode; onClick: () => void; title: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm text-ink transition-colors hover:bg-surface-2 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function CastChip({ actor, on, onHover, onToggle }: { actor: Actor; on: boolean; onHover: (key: string | null) => void; onToggle: () => void }) {
  const color = displayColor(actor.color, useIsDark());
  return (
    <button
      type="button"
      aria-pressed={on}
      className="flow-cast-chip"
      style={{ "--c": color } as CSSProperties}
      title={`Show only what ${actor.name} does`}
      onMouseEnter={() => onHover(actor.key)}
      onMouseLeave={() => onHover(null)}
      onClick={onToggle}
    >
      <span className="flow-cast-dot">
        {actor.tag !== undefined || actor.icon !== undefined ? (
          <Glyph tag={actor.tag} glyph={actor.glyph} icon={actor.icon} color={actor.color} size={12} />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
        )}
      </span>
      {actor.name}
    </button>
  );
}

function Inner({
  doc,
  flow,
  selected,
  onSelect,
  mutateWith,
  readOnly,
  resolveType,
  embedded,
  walk: walkProp,
  onWalk,
}: FlowCanvasProps) {
  const editable = !readOnly && mutateWith !== undefined;
  const rf = useReactFlow<FNode, FEdge>();
  const wrapper = useRef<HTMLDivElement>(null);
  const flowId = flow.id;
  const placed = useMemo(() => viewPositions(doc, flowId), [doc, flowId]);
  const layout = useMemo(() => layoutFlow(flow, placed), [flow, placed]);
  const cast = useMemo(() => flowCast(doc, flow, resolveType), [doc, flow, resolveType]);
  const numbers = useMemo(() => flowNumbers(flow), [flow]);

  /* ---- Nodes: where the layout puts them, and where they're being dragged ---- */
  const build = useCallback((): StepNode[] => {
    const seen = new Set<string>();
    return flow.nodes.flatMap((decl) => {
      const b = layout.boxes.get(decl.id);
      if (!b || seen.has(decl.id)) return [];
      seen.add(decl.id);
      return [{ id: decl.id, type: "flowNode" as const, position: { x: b.x, y: b.y }, width: b.w, height: b.h, data: { decl, look: nodeLook(decl, cast) } }];
    });
  }, [flow, layout, cast]);
  const [nodes, setNodes] = useState<StepNode[]>(build);
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]));
      return build().map((n) => {
        const o = old.get(n.id);
        return o?.measured ? { ...n, measured: o.measured } : n;
      });
    });
  }, [build]);
  const boxes = useMemo(
    () => new Map<string, Box>(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, w: n.width ?? 0, h: n.height ?? 0 }])),
    [nodes],
  );
  const groups = useMemo(() => groupBoxes(flow, boxes), [flow, boxes]);
  const routes = useMemo(() => routeFlow(flow, boxes), [flow, boxes]);

  /* ---- Selection: one key, kept by whoever renders the canvas ---- */
  const selRef = useRef(selected);
  selRef.current = selected;
  const select = useCallback(
    (key: string | null) => {
      if (selRef.current === key) return;
      selRef.current = key;
      onSelect(key);
    },
    [onSelect],
  );
  const selIds = useMemo(() => new Set(keyNodes(selected)), [selected]);
  const selGroup = keyGroup(selected);
  const selEdge = keyEdge(selected);
  const single = keyNode(selected) ?? null;

  /* ---- Playing ---- */
  const [ownWalk, setOwnWalk] = useState<FlowWalk | null>(null);
  const walk = onWalk ? walkProp ?? null : ownWalk;
  const setWalk = useCallback((w: FlowWalk | null) => (onWalk ? onWalk(w) : setOwnWalk(w)), [onWalk]);
  const path = walk?.path ?? null;
  const now = path ? path[path.length - 1] ?? null : null;
  const been = useMemo(() => new Set(path ?? []), [path]);
  const walked = useMemo(() => (path ? walkEdges(flow, path) : []), [flow, path]);
  const nextUp = useMemo(() => new Set(now ? flowNext(flow, now).map((n) => n.edge.to) : []), [flow, now]);
  const nextEdges = useMemo(() => new Map(now ? flowNext(flow, now).map((n) => [n.index, n.edge.to]) : []), [flow, now]);
  const play = () => {
    const first = flowStart(flow);
    if (!first) return;
    select(null);
    setEditing(null);
    setWalk({ path: [first], playing: true });
  };
  /* ---- The cast: spotlight one component's part ---- */
  const [spot, setSpot] = useState<string | null>(null);
  const [hoverSpot, setHoverSpot] = useState<string | null>(null);
  const lit = hoverSpot ?? spot;
  const liveSpot = lit !== null && cast.some((a) => a.key === lit) ? lit : null;

  /* ---- Editing ---- */
  const [editing, setEditing] = useState<string | null>(null);
  const cells = useCallback(
    (from: ReadonlyMap<string, Box>) =>
      Object.fromEntries([...from].map(([id, b]) => [id, [Math.round(b.x / FLOW_CELL), Math.round(b.y / FLOW_CELL)] as [number, number]])),
    [],
  );
  const boxesRef = useRef(boxes);
  boxesRef.current = boxes;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  const commitName = useCallback(
    (id: string, value: string) => {
      setEditing(null);
      const name = value.trim();
      if (isGroupId(id)) {
        mutateWith?.((d) => ({ doc: setFlowGroup(d, flowId, id.slice(GROUP_PREFIX.length), { name: name === "" ? null : name }), value: null }));
        return;
      }
      // A node still called what it was made as ("New step", id new_step)
      // takes its id from its first real name, so the code reads like the canvas.
      const node = flowNodeOf(flow, id);
      const made = node?.name !== undefined && node.name === DEFAULT_NAMES[node.node] && new RegExp(`^${slug(node.name)}(_\\d+)?$`).test(id);
      const seed = slug(name);
      let next = id;
      if (made && seed !== "" && name !== node.name) {
        const taken = new Set([...flow.nodes.map((n) => n.id), ...flow.groups.map((g) => g.id)]);
        next = seed;
        for (let i = 2; taken.has(next); i++) next = `${seed}_${i}`;
      }
      const done = mutateWith?.((d) => ({
        doc: setFlowNode(d, flowId, id, { name: name === "" ? null : name, ...(next !== id ? { id: next } : {}) }),
        value: next,
      }));
      if (done !== undefined && done !== id) select(nodeKey(done));
    },
    [mutateWith, flow, flowId, select],
  );
  const cancelEdit = useCallback(() => setEditing(null), []);

  /** Add a node: joined on from the selected one, done by the same component. */
  const add = useCallback(
    (kind: FlowNodeKind, fromId?: string | null, at?: { x: number; y: number }) => {
      if (!mutateWith) return;
      const from = flowNodeOf(flow, fromId ?? undefined);
      const joins = from && from.node !== "note" && (from.node !== "end" || kind === "note") && kind !== "start";
      const made = mutateWith((d) => {
        const r = addFlowNode(
          d,
          flowId,
          {
            node: kind,
            ...(DEFAULT_NAMES[kind] !== undefined ? { name: DEFAULT_NAMES[kind] } : {}),
            ...(from?.actor && kind !== "note" ? { actor: from.actor } : {}),
            ...(from?.group !== undefined && !at ? { group: from.group } : {}),
          },
          joins ? (kind === "note" ? { from: from.id, arrow: "--" } : from.id) : undefined,
        );
        if (!at) return { doc: r.doc, value: r.id };
        // Dropped at a spot: everything stays where it is now, and the new node goes there.
        const size = flowNodeSize({ node: kind } as FlowNodeDecl);
        const cell: [number, number] = [Math.round((at.x - (joins ? 0 : size.w / 2)) / FLOW_CELL), Math.round((at.y - size.h / 2) / FLOW_CELL)];
        return { doc: placeViewNodes(r.doc, flowId, { ...cells(boxesRef.current), [r.id]: cell }), value: r.id };
      });
      if (made) {
        select(nodeKey(made));
        setEditing(made);
      }
    },
    [mutateWith, flow, flowId, cells, select],
  );
  const addAfter = useCallback((id: string) => add("step", id), [add]);

  /** A new arrow from one node to another. */
  const connect = (source: string, target: string) => {
    if (!mutateWith || source === target || isGroupId(source) || isGroupId(target)) return;
    const index = mutateWith((d) => {
      const r = addFlowEdge(d, flowId, source, target);
      return { doc: r.doc, value: r.index };
    });
    if (index !== undefined) select(edgeKey(index));
  };

  const remove = useCallback(
    (ids: string[], edges: number[]) => {
      if (!mutateWith || (ids.length === 0 && edges.length === 0)) return;
      mutateWith((d) => {
        let next = d;
        const nodeIds = ids.filter((id) => !isGroupId(id));
        // Arrows on a removed node go with it (and the flow heals around it).
        if (nodeIds.length === 0) for (const i of [...edges].sort((a, b) => b - a)) next = removeFlowEdge(next, flowId, i);
        if (nodeIds.length > 0) next = removeFlowNodes(next, flowId, nodeIds, { heal: true });
        for (const id of ids.filter(isGroupId)) next = removeFlowGroup(next, flowId, id.slice(GROUP_PREFIX.length));
        return { doc: next, value: null };
      });
      select(null);
    },
    [mutateWith, flowId, select],
  );

  const groupSelection = () => {
    const ids = [...selIds];
    if (!mutateWith || ids.length === 0) return;
    const made = mutateWith((d) => {
      const r = addFlowGroup(d, flowId, { name: "Group" }, ids);
      return { doc: r.doc, value: r.id };
    });
    if (made) {
      select(groupKey(made));
      setEditing(GROUP_PREFIX + made);
    }
  };

  const tidy = () => {
    mutateWith?.((d) => ({ doc: clearViewLayout(d, flowId), value: null }));
    setTimeout(() => void rf.fitView({ padding: 0.15, maxZoom: 1, duration: 300 }), 60);
  };

  /* ---- React Flow wiring ---- */
  const onNodesChange = useCallback(
    (changes: NodeChange<FNode>[]) => {
      const mine = changes.filter(
        (c): c is NodeChange<StepNode> => (c.type === "position" || c.type === "dimensions") && !isGroupId(c.id),
      );
      const groupMoves = changes.filter((c) => c.type === "position" && isGroupId(c.id));
      if (mine.length > 0 || groupMoves.length > 0)
        setNodes((prev) => {
          let next = mine.length > 0 ? applyNodeChanges(mine, prev) : prev;
          // A dragged group takes its members along.
          for (const c of groupMoves) {
            if (c.type !== "position" || !c.position) continue;
            const gid = c.id.slice(GROUP_PREFIX.length);
            const live = new Map<string, Box>(next.map((n) => [n.id, { x: n.position.x, y: n.position.y, w: n.width ?? 0, h: n.height ?? 0 }]));
            const g = groupBoxes(flow, live).find((x) => x.id === gid);
            if (!g) continue;
            const dx = c.position.x - g.box.x;
            const dy = c.position.y - g.box.y;
            if (dx === 0 && dy === 0) continue;
            next = next.map((n) => (n.data.decl.group === gid ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n));
          }
          return next;
        });
      const selects = changes.filter((c) => c.type === "select");
      if (selects.length === 0) return;
      const cur = new Set<string>(keyNodes(selRef.current));
      const g = keyGroup(selRef.current);
      if (g !== undefined) cur.add(GROUP_PREFIX + g);
      const before = [...cur].sort().join();
      for (const c of selects) {
        if (c.selected) cur.add(c.id);
        else cur.delete(c.id);
      }
      if ([...cur].sort().join() === before) return;
      const ids = [...cur];
      const steps = ids.filter((id) => !isGroupId(id));
      select(steps.length > 0 ? nodesKey(steps) : ids[0] ? groupKey(ids[0].slice(GROUP_PREFIX.length)) : null);
    },
    [flow, select],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange<FEdge>[]) => {
      for (const c of changes) {
        if (c.type !== "select") continue;
        const key = edgeKey(Number(c.id.slice(1)));
        if (c.selected) select(key);
        else if (selRef.current === key) select(null);
      }
    },
    [select],
  );

  const dragStart = useRef<{ boxes: Map<string, Box>; groups: FlowGroupBox[] } | null>(null);
  const onNodeDragStop = (dragged: FNode[]) => {
    const s = dragStart.current;
    dragStart.current = null;
    if (!s || !mutateWith) return;
    const at = new Map(s.boxes);
    let moved = false;
    for (const d of dragged) {
      if (isGroupId(d.id)) {
        const g = s.groups.find((x) => GROUP_PREFIX + x.id === d.id);
        if (!g) continue;
        const dx = d.position.x - g.box.x;
        const dy = d.position.y - g.box.y;
        if (dx === 0 && dy === 0) continue;
        moved = true;
        for (const n of flow.nodes) {
          const b = s.boxes.get(n.id);
          if (n.group === g.id && b && !dragged.some((x) => x.id === n.id)) at.set(n.id, { ...b, x: b.x + dx, y: b.y + dy });
        }
      } else {
        const b = s.boxes.get(d.id);
        if (!b || (b.x === d.position.x && b.y === d.position.y)) continue;
        moved = true;
        at.set(d.id, { ...b, x: d.position.x, y: d.position.y });
      }
    }
    if (moved) mutateWith((d) => ({ doc: placeViewNodes(d, flowId, cells(at)), value: null }));
  };

  /* ---- Keys: Enter renames, Tab adds the next step ---- */
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (t && t !== document.body && !wrapper.current?.contains(t)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || walk) return;
      const id = keyNode(selRef.current);
      if (!id) return;
      if (e.key === "Enter" || e.key === "F2") setEditing(id);
      else if (e.key === "Tab") addAfter(id);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, walk, addAfter]);

  /* ---- What React Flow draws ---- */
  const handoffs = useMemo(
    () =>
      flow.edges.map((e) => {
        const h = edgeHandoff(doc.connections, flow, e);
        const known = (id: string) => {
          const a = flowNodeOf(flow, id)?.actor;
          return !a || !cast.find((x) => x.key === pathToString(a))?.missing;
        };
        return {
          handoff: h !== null,
          warned: h !== null && h.connection < 0 && flowNodeOf(flow, e.to)?.node !== "end" && known(e.from) && known(e.to),
        };
      }),
    [doc.connections, flow, cast],
  );
  const rfNodes = useMemo<FNode[]>(
    () => [
      ...groups.map(
        (g): GroupNode => ({
          id: GROUP_PREFIX + g.id,
          type: "flowGroup",
          position: { x: g.box.x, y: g.box.y },
          width: g.box.w,
          height: g.box.h,
          zIndex: -1,
          selected: selGroup === g.id,
          draggable: editable,
          className: liveSpot !== null || path ? "flow-dim" : undefined,
          data: { group: g.id, ...(g.name !== undefined ? { name: g.name } : {}) },
        }),
      ),
      ...nodes.map((n): StepNode => ({ ...n, selected: selIds.has(n.id), draggable: editable })),
    ],
    [groups, nodes, selGroup, selIds, editable, liveSpot, path],
  );
  const rfEdges = useMemo<FEdge[]>(
    () =>
      routes.map((route) => {
        const edge = flow.edges[route.index]!;
        return {
          id: `e${route.index}`,
          source: edge.from,
          target: edge.to,
          sourceHandle: route.from,
          targetHandle: route.to,
          type: "flowEdge",
          selected: selEdge === route.index,
          data: { route, edge, ...(handoffs[route.index] ?? { handoff: false, warned: false }) },
        };
      }),
    [routes, flow, selEdge, handoffs],
  );

  const actorOf = (decl: FlowNodeDecl) => (decl.actor ? pathToString(decl.actor) : null);
  const view = useMemo<View>(
    () => ({
      editable,
      editing,
      commitName,
      cancelEdit,
      numbers,
      dim: (decl) => liveSpot !== null && actorOf(decl) !== liveSpot,
      been,
      now,
      ahead: (id) => path !== null && !been.has(id) && !nextUp.has(id),
      litEdges: new Set(walked),
      travel: path && walked.length > 0 && walked.length === path.length - 1 ? { index: walked[walked.length - 1]!, token: `${path.length}` } : null,
      dimEdge: (index) => {
        const e = flow.edges[index];
        if (!e) return false;
        if (path !== null) return !walked.includes(index) && !nextEdges.has(index);
        if (liveSpot === null) return false;
        const a = flowNodeOf(flow, e.from);
        const b = flowNodeOf(flow, e.to);
        return (a ? actorOf(a) : null) !== liveSpot && (b ? actorOf(b) : null) !== liveSpot;
      },
      choose: path ? (index) => {
        const to = nextEdges.get(index);
        if (to !== undefined) setWalk({ path: [...path, to], playing: true });
      } : null,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setWalk and rename are stable in effect; the rest is listed
    [editable, editing, commitName, cancelEdit, numbers, liveSpot, been, now, path, nextUp, walked, nextEdges, flow],
  );

  // A flow opens where it starts, at a size that reads: all of it when it
  // fits, else its top, with the rest a scroll away. The embedded canvas
  // can't be panned, so it always shows the whole flow, clear of its bar.
  const [inited, setInited] = useState(false);
  const opened = useRef(false);
  const frame = useCallback((glide?: { duration: number }) => {
    const el = wrapper.current;
    if (!el || layout.boxes.size === 0) return;
    const b = flowBounds(layout, routeFlow(flow, layout.boxes));
    const [top, side, bottom] = embedded ? [20, 20, 76] : [72, 40, 96];
    const [w, h] = [el.clientWidth - side * 2, el.clientHeight - top - bottom];
    if (w <= 0 || h <= 0) return;
    const fit = Math.min(w / b.w, h / b.h, 1);
    if (embedded || fit >= READABLE) {
      void rf.setViewport({ x: side + (w - b.w * fit) / 2 - b.x * fit, y: top + (h - b.h * fit) / 2 - b.y * fit, zoom: fit }, glide);
      return;
    }
    const zoom = READABLE;
    const first = layout.boxes.get(flowStart(flow) ?? "") ?? [...layout.boxes.values()][0]!;
    // Its start in the middle, unless that leaves the left of the canvas empty.
    let x = el.clientWidth / 2 - (first.x + first.w / 2) * zoom;
    if (b.w * zoom <= w) x = side + (w - b.w * zoom) / 2 - b.x * zoom;
    else if (b.x * zoom + x > side) x = side - b.x * zoom;
    void rf.setViewport({ x, y: top - b.y * zoom, zoom });
  }, [embedded, layout, flow, rf]);
  useEffect(() => {
    if (!inited || (opened.current && !embedded)) return;
    opened.current = true;
    frame();
  }, [inited, embedded, frame]);
  useEffect(() => {
    const el = wrapper.current;
    if (!embedded || !inited || !el) return;
    const ro = new ResizeObserver(() => frame());
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedded, inited, frame]);

  // Keep the node the walk is on in view and, at a fork, the nodes to choose
  // between: the bar sits over the foot of the canvas, a fork's choices above it.
  const panned = useRef(false);
  useEffect(() => {
    const el = wrapper.current;
    if (!el) return;
    const glide = { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400 };
    const b = now ? boxes.get(now) : undefined;
    const ways = now ? flowNext(flow, now).map((n) => boxes.get(n.edge.to)).filter((t) => t !== undefined) : [];
    const fork = ways.length > 1;
    if (!b || (embedded && !fork)) {
      // The embedded canvas shows the whole flow again once the choice is made.
      if (embedded && panned.current) frame(glide);
      panned.current = false;
      return;
    }
    const { x, y, zoom } = rf.getViewport();
    const [w, h] = [el.clientWidth, el.clientHeight];
    const [above, side] = [embedded ? 20 : 64, embedded ? 20 : 32];
    const below = fork ? 105 + 32 * ways.length : embedded ? 76 : 140;
    let r = { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
    if (fork) {
      const all = [b, ...ways];
      const u = {
        x0: Math.min(...all.map((t) => t.x)),
        y0: Math.min(...all.map((t) => t.y)),
        x1: Math.max(...all.map((t) => t.x + t.w)),
        y1: Math.max(...all.map((t) => t.y + t.h)),
      };
      // The choices too, when they fit; else the node alone.
      if ((u.y1 - u.y0) * zoom <= h - above - below && (u.x1 - u.x0) * zoom <= w - side * 2) r = u;
    }
    const [rw, rh] = [(r.x1 - r.x0) * zoom, (r.y1 - r.y0) * zoom];
    const [left, top] = [r.x0 * zoom + x, r.y0 * zoom + y];
    const offX = left < side || left + rw > w - side;
    const offY = top < above || top + rh > h - below;
    if (!offX && !offY) return;
    // In the editor the node goes a third of the way down, so the next few
    // steps show too; the embedded canvas moves no further than it must.
    const lowest = Math.max(above, h - below - rh);
    const wanted = embedded ? top : h / 3 - (b.h * zoom) / 2 - (b.y - r.y0) * zoom;
    panned.current = true;
    void rf.setViewport(
      {
        x: offX ? (w - rw) / 2 - r.x0 * zoom : x,
        y: offY ? Math.min(Math.max(wanted, above), lowest) - r.y0 * zoom : y,
        zoom,
      },
      glide,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new step moves the view, not a new layout
  }, [now]);

  const empty = flow.nodes.length === 0;
  const selDecl = flowNodeOf(flow, single ?? undefined);
  return (
    <ViewCtx.Provider value={view}>
      <div ref={wrapper} className="flow-canvas relative min-h-0 flex-1 bg-ground">
        <ReactFlow<FNode, FEdge>
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          connectionMode={ConnectionMode.Loose}
          onNodeDragStart={() => {
            dragStart.current = { boxes: new Map(boxesRef.current), groups: groupsRef.current };
          }}
          onNodeDragStop={(_e, node, dragged) => onNodeDragStop(dragged.length > 0 ? dragged : [node])}
          onConnect={(c) => connect(c.source, c.target)}
          onConnectEnd={(event, state) => {
            // React Flow joined it to a handle already (onConnect).
            if (!editable || state.toNode || !state.fromNode) return;
            // A touch ends on the element it began on: ask what is under it.
            const p = "changedTouches" in event ? event.changedTouches[0]! : event;
            const under = document.elementFromPoint(p.clientX, p.clientY);
            if (!under?.closest(".react-flow__pane")) return;
            // Let go on a node, away from its handles: an arrow to it.
            const over = under.closest<HTMLElement>(".react-flow__node")?.dataset.id;
            if (over !== undefined && !isGroupId(over)) return connect(state.fromNode.id, over);
            // Let go over empty canvas: a new step there, joined on.
            add("step", state.fromNode.id, rf.screenToFlowPosition({ x: p.clientX, y: p.clientY }));
          }}
          onDelete={({ nodes: gone, edges }) => remove(gone.map((n) => n.id), edges.map((e) => Number(e.id.slice(1))))}
          onNodeClick={(_e, n) => {
            // Playing: clicking a node the walk can go to takes that way.
            if (!path || !now) return;
            const way = flowNext(flow, now).find((x) => x.edge.to === n.id);
            if (way) setWalk({ path: [...path, n.id], playing: true });
          }}
          onNodeDoubleClick={(_e, n) => {
            if (editable && !walk) setEditing(n.id);
          }}
          onClickCapture={(e) => {
            const chip = (e.target as Element).closest<HTMLElement>("[data-flow-edge]");
            if (!chip) return;
            e.stopPropagation();
            const index = Number(chip.dataset.flowEdge);
            if (view.choose && nextEdges.has(index)) view.choose(index);
            else select(edgeKey(index));
          }}
          onDoubleClick={(e) => {
            // Double-click empty canvas: a step right there.
            if (!editable || walk || !(e.target as Element).classList.contains("react-flow__pane")) return;
            add("step", null, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }}
          onPaneClick={() => {
            select(null);
            setEditing(null);
          }}
          nodesDraggable={editable}
          nodesConnectable={editable}
          elementsSelectable={!walk}
          edgesReconnectable={false}
          onInit={() => setInited(true)}
          minZoom={0.2}
          snapToGrid
          snapGrid={[FLOW_CELL, FLOW_CELL]}
          connectionRadius={36}
          deleteKeyCode={editable && !walk ? ["Backspace", "Delete"] : null}
          selectionKeyCode={editable ? "Shift" : null}
          multiSelectionKeyCode={editable ? ["Shift", "Meta", "Control"] : null}
          zoomOnDoubleClick={false}
          preventScrolling={!embedded}
          zoomOnScroll={!embedded}
          zoomOnPinch={!embedded}
          panOnDrag={!embedded}
          autoPanOnNodeDrag={!embedded}
          autoPanOnConnect={!embedded}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={FLOW_CELL} size={1} color="var(--dot)" />
          {!embedded && <CanvasControls />}
        </ReactFlow>

        {empty && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="pointer-events-auto max-w-[400px] text-center">
              <p className="text-base font-medium text-ink">{flow.name ?? flow.id} has no steps yet</p>
              <p className="pt-1 text-sm text-ink-3">
                A flow is what happens, in order: steps the components take, the decisions between them, the states
                things rest in. Each step shows who does it.
              </p>
              {editable && (
                <Button className="mt-3" icon={<Icon.Play />} onClick={() => add("start")}>
                  Add where it starts
                </Button>
              )}
            </div>
          </div>
        )}

        {cast.length > 0 && !embedded && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex p-3">
            <div
              role="toolbar"
              aria-label="Who takes part"
              className="pointer-events-auto flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-sm"
            >
              {cast.map((a) => (
                <CastChip key={a.key} actor={a} on={spot === a.key} onHover={setHoverSpot} onToggle={() => setSpot((s) => (s === a.key ? null : a.key))} />
              ))}
            </div>
          </div>
        )}

        {walk && path ? (
          <FlowPlayBar
            flow={flow}
            path={path}
            playing={walk.playing}
            onWalk={setWalk}
            onClose={() => setWalk(null)}
            compact={embedded}
            mark={(id) => {
              const d = flowNodeOf(flow, id);
              return d ? <MiniMark decl={d} look={nodeLook(d, cast)} /> : null;
            }}
            actorName={(id) => {
              const d = flowNodeOf(flow, id);
              return d ? nodeLook(d, cast).actor?.name : undefined;
            }}
          />
        ) : (
          !empty && (
            <div
              role="toolbar"
              aria-label="Flow"
              className="absolute bottom-4 left-1/2 flex max-w-[calc(100%-7rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-lg border border-line bg-surface p-1 shadow-md"
            >
              {editable && (
                <>
                  <ToolButton onClick={() => add("step", single)} title="A step: something a component does. Joined on from the selected node.">
                    <Icon.Step className="h-3.5 w-3.5" /> Step
                  </ToolButton>
                  <ToolButton onClick={() => add("decision", single)} title="A decision: a question, with an arrow out for each answer">
                    <Icon.Decision className="h-3.5 w-3.5" /> Decision
                  </ToolButton>
                  <ToolButton onClick={() => add("state", single)} title="A state: something that is, for a while">
                    <Icon.State className="h-3.5 w-3.5" /> State
                  </ToolButton>
                  <ToolButton onClick={() => add("end", single)} title="An end: an outcome of the flow">
                    <Icon.Flag className="h-3.5 w-3.5" /> End
                  </ToolButton>
                  <ToolButton onClick={() => add("note", single)} title="A note, tied to the selected node">
                    <Icon.Note className="h-3.5 w-3.5" /> Note
                  </ToolButton>
                  <span className="mx-1 h-4 w-px shrink-0 bg-line" />
                  <ToolButton onClick={groupSelection} disabled={selIds.size === 0} title="Put the selected nodes in a group: a phase, a transaction, a loop">
                    <Icon.Group className="h-3.5 w-3.5" /> Group
                  </ToolButton>
                  {placed.size > 0 && (
                    <ToolButton onClick={tidy} title="Forget where nodes were dragged: arrange the flow automatically">
                      <Icon.Layout className="h-3.5 w-3.5" /> Tidy
                    </ToolButton>
                  )}
                  <span className="mx-1 h-4 w-px shrink-0 bg-line" />
                </>
              )}
              <ToolButton onClick={play} title="Walk through the flow from its start">
                <Icon.Play className="h-3.5 w-3.5 text-accent" /> Play
              </ToolButton>
            </div>
          )
        )}
        {editable && selDecl && !walk && selDecl.node !== "end" && selDecl.node !== "note" && nodes.length === 1 && (
          <p className="pointer-events-none absolute inset-x-0 bottom-16 text-center text-xs text-ink-3">
            Press Tab for the next step, or pull an arrow out of its edge.
          </p>
        )}
      </div>
    </ViewCtx.Provider>
  );
}

export function FlowCanvas(props: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}
