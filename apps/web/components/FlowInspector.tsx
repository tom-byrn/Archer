"use client";

import { useMemo, type ReactNode } from "react";
import { lookupType } from "@archer/catalog";
import {
  FLOW_ARROWS,
  FLOW_ARROW_INFO,
  FLOW_NODE_INFO,
  FLOW_NODE_KINDS,
  addConnection,
  addFlowEdge,
  allViews,
  connectionKey,
  edgeHandoff,
  findComponent,
  flowNodeName,
  flowOrder,
  pathToString,
  removeFlowEdge,
  removeFlowGroup,
  removeFlowNodes,
  removeView,
  resolveColor,
  setFlowEdge,
  setFlowGroup,
  setFlowNode,
  setViewMeta,
  type ArchDoc,
  type FlowEdgeDecl,
  type FlowGroupDecl,
  type FlowNode,
  type FlowNodeDecl,
  type FlowNodeKind,
} from "@archer/lang";
import { flowCast, nodeLook, type Actor, type ResolveType } from "@/lib/flowLook";
import { displayColor, useIsDark } from "@/lib/useIsDark";
import { edgeKey, groupKey, keyEdge, keyGroup, keyNodes, nodeKey } from "@/lib/viewKeys";
import { ColorPicker } from "./ColorPicker";
import { CommitInput } from "./DetailPanel";
import { IconPicker } from "./IconPicker";
import { TypeCombobox } from "./TypeCombobox";
import { ComponentPicker, IdInput, NameInput, type Mutate } from "./ViewInspector";
import { Glyph } from "./nodes";
import { Button, Icon, IconButton, PropertyRow, Section, Segmented, SidePanel, TextArea, cx, inputCls } from "./ui";

const KIND_ICON: Record<FlowNodeKind, (p: { className?: string }) => ReactNode> = {
  start: Icon.Play,
  step: Icon.Step,
  decision: Icon.Decision,
  state: Icon.State,
  end: Icon.Flag,
  note: Icon.Note,
};

const ARROW_GLYPH: Record<FlowEdgeDecl["arrow"], string> = { "->": "→", "-->": "⇠", "~>": "⤳", "--": "—" };

/** The right-hand panel of a flow: the flow itself, or the node, arrow or group selected on its canvas. */
export function FlowInspector({
  doc,
  flow,
  selected,
  onSelect,
  mutate,
  readOnly,
  resolveType,
  onShowConnection,
  onPlay,
  onDeleted,
}: {
  doc: ArchDoc;
  flow: FlowNode;
  selected: string | null;
  onSelect: (key: string | null) => void;
  mutate: Mutate;
  readOnly: boolean;
  resolveType?: ResolveType;
  /** Show a connection on the architecture canvas. */
  onShowConnection?: (key: string) => void;
  onPlay?: () => void;
  onDeleted: () => void;
}) {
  const ids = keyNodes(selected);
  const node = ids.length === 1 ? flow.nodes.find((n) => n.id === ids[0]) : undefined;
  const edgeIndex = keyEdge(selected);
  const edge = edgeIndex !== undefined ? flow.edges[edgeIndex] : undefined;
  const group = flow.groups.find((g) => g.id === keyGroup(selected));
  const many = ids.length > 1 ? ids.filter((id) => flow.nodes.some((n) => n.id === id)) : [];
  const cast = useMemo(() => flowCast(doc, flow, resolveType), [doc, flow, resolveType]);
  const item = node ?? edge ?? group ?? (many.length > 0 ? many : undefined);

  const title = node
    ? `${FLOW_NODE_INFO[node.node].label} · ${flowNodeName(node)}`
    : edge
      ? `${FLOW_ARROW_INFO[edge.arrow].label} · arrow`
      : group
        ? `Group · ${group.name ?? group.id}`
        : many.length > 0
          ? `${many.length} nodes`
          : (flow.name ?? flow.id);

  const remove = () => {
    if (node) mutate((d) => removeFlowNodes(d, flow.id, [node.id], { heal: true }));
    else if (edge && edgeIndex !== undefined) mutate((d) => removeFlowEdge(d, flow.id, edgeIndex));
    else if (group) mutate((d) => removeFlowGroup(d, flow.id, group.id));
    else if (many.length > 0) mutate((d) => removeFlowNodes(d, flow.id, many, { heal: true }));
    onSelect(null);
  };

  return (
    <SidePanel resizable defaultWidth={380}>
      <div className="flex h-full flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
          <Icon.Flow className="h-4 w-4 text-accent" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</span>
          {item && !readOnly && (
            <IconButton label={group ? "Ungroup" : "Delete"} onClick={remove}>
              {group ? <Icon.Ungroup /> : <Icon.Trash />}
            </IconButton>
          )}
          {item && (
            <IconButton label="Close" onClick={() => onSelect(null)}>
              <Icon.Close />
            </IconButton>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {node ? (
            <NodeForm key={selected} doc={doc} flow={flow} node={node} cast={cast} mutate={mutate} readOnly={readOnly} onSelect={onSelect} />
          ) : edge && edgeIndex !== undefined ? (
            <ArrowForm key={selected} doc={doc} flow={flow} edge={edge} index={edgeIndex} mutate={mutate} readOnly={readOnly} onSelect={onSelect} onShowConnection={onShowConnection} />
          ) : group ? (
            <GroupForm key={selected} flow={flow} group={group} mutate={mutate} readOnly={readOnly} onSelect={onSelect} />
          ) : many.length > 0 ? (
            <Section title="Selection">
              <ul className="flex flex-col">
                {many.map((id) => (
                  <NodeRow key={id} flow={flow} id={id} cast={cast} onSelect={onSelect} />
                ))}
              </ul>
              <p className="pt-2 text-xs text-ink-3">Group in the toolbar puts these in a group; drag any of them to move them all.</p>
            </Section>
          ) : (
            <FlowDetails doc={doc} flow={flow} cast={cast} mutate={mutate} readOnly={readOnly} onSelect={onSelect} onPlay={onPlay} onDeleted={onDeleted} />
          )}
        </div>
      </div>
    </SidePanel>
  );
}

function ActorDot({ actor, size = 16 }: { actor: Actor | undefined; size?: number }) {
  const color = displayColor(actor?.color, useIsDark());
  if (!actor) return <span className="shrink-0" style={{ width: size, height: size }} />;
  if (actor.tag !== undefined || actor.icon !== undefined)
    return <Glyph tag={actor.tag} glyph={actor.glyph} icon={actor.icon} color={actor.color} size={size} className="shrink-0" />;
  return (
    <span className="flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
    </span>
  );
}

/** A node in a list: its number, kind, name and who does it. */
function NodeRow({ flow, id, cast, number, onSelect, arrow, hint }: { flow: FlowNode; id: string; cast: readonly Actor[]; number?: number; onSelect: (key: string | null) => void; arrow?: string; hint?: string }) {
  const n = flow.nodes.find((x) => x.id === id);
  const isDark = useIsDark();
  if (!n) return null;
  const look = nodeLook(n, cast);
  const KindIcon = KIND_ICON[n.node];
  return (
    <li>
      <button type="button" onClick={() => onSelect(nodeKey(id))} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-surface-2">
        {number !== undefined && <span className="w-4 shrink-0 text-right text-xs tabular-nums text-ink-3">{number}</span>}
        {arrow && <span className="w-4 shrink-0 text-center text-ink-3">{arrow}</span>}
        <span className="flex shrink-0" style={{ color: displayColor(look.color, isDark) ?? "var(--ink-3)" }}>
          <KindIcon className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1 truncate">{flowNodeName(n)}</span>
        <span className="max-w-[45%] shrink-0 truncate text-xs text-ink-3">{hint ?? look.actor?.name}</span>
      </button>
    </li>
  );
}

function NodeForm({
  doc,
  flow,
  node,
  cast,
  mutate,
  readOnly,
  onSelect,
}: {
  doc: ArchDoc;
  flow: FlowNode;
  node: FlowNodeDecl;
  cast: readonly Actor[];
  mutate: Mutate;
  readOnly: boolean;
  onSelect: (key: string | null) => void;
}) {
  const set = (meta: Parameters<typeof setFlowNode>[3]) => mutate((d) => setFlowNode(d, flow.id, node.id, meta));
  const component = node.actor ? findComponent(doc, node.actor) : undefined;
  const look = nodeLook(node, cast);
  const out = flow.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.from === node.id);
  const into = flow.edges.map((e, i) => ({ e, i })).filter(({ e }) => e.to === node.id && e.from !== node.id);
  const others = flow.nodes.filter((n) => n.id !== node.id);
  return (
    <>
      <Section title={FLOW_NODE_INFO[node.node].label}>
        <PropertyRow label="Kind">
          <Segmented
            label="Kind"
            value={node.node}
            options={FLOW_NODE_KINDS.map((k) => {
              const KindIcon = KIND_ICON[k];
              return { value: k, label: FLOW_NODE_INFO[k].label, title: `${FLOW_NODE_INFO[k].label}: ${FLOW_NODE_INFO[k].hint}`, icon: <KindIcon /> };
            })}
            onChange={(k) => !readOnly && set({ node: k })}
          />
        </PropertyRow>
        <p className="pb-1 pl-[100px] text-xs text-ink-3">{FLOW_NODE_INFO[node.node].hint}.</p>
        <PropertyRow label="Name">
          <NameInput key={node.name ?? ""} value={node.name} placeholder={flowNodeName(node)} readOnly={readOnly} onCommit={(name) => set({ name })} />
        </PropertyRow>
        <PropertyRow label="ID">
          <IdInput
            value={node.id}
            taken={[...flow.nodes.map((n) => n.id), ...flow.groups.map((g) => g.id)]}
            readOnly={readOnly}
            onCommit={(id) => {
              if (set({ id })) onSelect(nodeKey(id));
            }}
          />
        </PropertyRow>
        {node.node !== "note" && (
          <PropertyRow label={node.node === "state" ? "State of" : "Done by"} hint="The component that does this: its icon and colour go on the node">
            <ComponentPicker doc={doc} label="Done by" none="Nobody in particular" value={node.actor} disabled={readOnly} onChange={(actor) => set({ actor })} />
          </PropertyRow>
        )}
        <PropertyRow label={node.node === "note" ? "More" : "Details"} align="start">
          {readOnly ? (
            <span className="text-sm text-ink-2">{node.desc ?? "—"}</span>
          ) : (
            <TextArea
              key={`${node.id}-desc`}
              defaultValue={node.desc ?? ""}
              placeholder="What happens here, in a sentence"
              rows={2}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v !== (node.desc ?? "")) set({ desc: v === "" ? null : v });
              }}
            />
          )}
        </PropertyRow>
        {flow.groups.length > 0 && (
          <PropertyRow label="Group">
            <select aria-label="Group" disabled={readOnly} value={node.group ?? ""} onChange={(e) => set({ group: e.target.value === "" ? null : e.target.value })} className={cx(inputCls, "h-7")}>
              <option value="">None</option>
              {flow.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name ?? g.id}
                </option>
              ))}
            </select>
          </PropertyRow>
        )}
      </Section>
      {!readOnly && node.node !== "note" && (
        <Section title="Look">
          <PropertyRow label="Icon" align="start">
            <IconPicker
              value={node.icon}
              type={component?.type !== undefined ? { tag: component.type } : undefined}
              onChange={(icon) => set({ icon })}
            />
          </PropertyRow>
          <PropertyRow label="Color" align="start">
            <ColorPicker
              value={node.color}
              typeColor={look.actor?.color ?? (component ? resolveColor(component.color) ?? lookupType(component.type)?.color : undefined)}
              onChange={(color) => set({ color })}
            />
          </PropertyRow>
          <p className="pl-[100px] text-xs text-ink-3">Left alone, a node takes the icon and colour of the component that does it.</p>
        </Section>
      )}
      <Section title={`Leads to · ${out.length}`}>
        <ul className="flex flex-col gap-1.5">
          {out.map(({ e, i }) => (
            <li key={i} className="flex items-center gap-2">
              <button type="button" onClick={() => onSelect(edgeKey(i))} title="Select this arrow" className="flex w-32 shrink-0 items-center gap-1.5 truncate text-left text-sm hover:text-accent">
                <span className="w-4 shrink-0 text-center text-ink-3">{ARROW_GLYPH[e.arrow]}</span>
                <span className="truncate">{flowNodeName(flow.nodes.find((n) => n.id === e.to) ?? node)}</span>
              </button>
              {readOnly ? (
                <span className="text-sm text-ink-2">{e.label}</span>
              ) : (
                <CommitInput
                  className="min-w-0 flex-1"
                  defaultValue={e.label ?? ""}
                  placeholder={node.node === "decision" ? "the answer, e.g. yes" : node.node === "state" ? "what happened" : "label"}
                  onCommit={(v) => mutate((d) => setFlowEdge(d, flow.id, i, { label: v === "" ? null : v }))}
                />
              )}
              {!readOnly && (
                <IconButton label="Remove this arrow" onClick={() => mutate((d) => removeFlowEdge(d, flow.id, i))}>
                  <Icon.Close />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
        {!readOnly && others.length > 0 && (
          <select
            aria-label="Add an arrow to"
            value=""
            onChange={(e) => {
              const to = e.target.value;
              if (to) mutate((d) => addFlowEdge(d, flow.id, node.id, to).doc);
            }}
            className={cx(inputCls, "mt-2 h-7")}
          >
            <option value="">Add an arrow to…</option>
            {[node, ...others].map((n) => (
              <option key={n.id} value={n.id}>
                {n.id === node.id ? "Itself (a loop)" : flowNodeName(n)}
              </option>
            ))}
          </select>
        )}
      </Section>
      {into.length > 0 && (
        <Section title={`Comes from · ${into.length}`}>
          <ul className="flex flex-col">
            {into.map(({ e, i }) => (
              <NodeRow key={i} flow={flow} id={e.from} cast={cast} onSelect={onSelect} arrow={ARROW_GLYPH[e.arrow]} hint={e.label} />
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function ArrowForm({
  doc,
  flow,
  edge,
  index,
  mutate,
  readOnly,
  onSelect,
  onShowConnection,
}: {
  doc: ArchDoc;
  flow: FlowNode;
  edge: FlowEdgeDecl;
  index: number;
  mutate: Mutate;
  readOnly: boolean;
  onSelect: (key: string | null) => void;
  onShowConnection?: (key: string) => void;
}) {
  const set = (meta: Parameters<typeof setFlowEdge>[3]) => mutate((d) => setFlowEdge(d, flow.id, index, meta));
  const pick = (end: "from" | "to") => (
    <select aria-label={end === "from" ? "From" : "To"} disabled={readOnly} value={edge[end]} onChange={(e) => set({ [end]: e.target.value })} className={cx(inputCls, "h-7")}>
      {flow.nodes.map((n) => (
        <option key={n.id} value={n.id}>
          {flowNodeName(n)}
        </option>
      ))}
    </select>
  );
  const handoff = edgeHandoff(doc.connections, flow, edge);
  const conn = handoff && handoff.connection >= 0 ? doc.connections[handoff.connection] : undefined;
  const name = (path: string[]) => findComponent(doc, path)?.name ?? pathToString(path);
  const from = flow.nodes.find((n) => n.id === edge.from);
  const to = flow.nodes.find((n) => n.id === edge.to);
  return (
    <>
      <Section title="Arrow">
        <PropertyRow label="Kind">
          <Segmented
            label="Kind"
            value={edge.arrow}
            options={FLOW_ARROWS.map((a) => ({ value: a, label: FLOW_ARROW_INFO[a].label, title: FLOW_ARROW_INFO[a].hint }))}
            onChange={(arrow) => !readOnly && set({ arrow })}
          />
        </PropertyRow>
        <p className="pb-1 pl-[100px] text-xs text-ink-3">{FLOW_ARROW_INFO[edge.arrow].hint}.</p>
        <PropertyRow label="From">{pick("from")}</PropertyRow>
        <PropertyRow label="To">{pick("to")}</PropertyRow>
        {!readOnly && edge.arrow !== "--" && (
          <div className="pb-1 pl-[100px]">
            <Button size="sm" variant="ghost" icon={<Icon.Swap />} onClick={() => set({ from: edge.to, to: edge.from })}>
              Turn it around
            </Button>
          </div>
        )}
        <PropertyRow label="Label">
          <NameInput
            value={edge.label}
            placeholder={from?.node === "decision" ? "The answer, e.g. yes" : from?.node === "state" ? "What happened, e.g. paid" : "e.g. POST /orders"}
            readOnly={readOnly}
            onCommit={(label) => set({ label })}
          />
        </PropertyRow>
        {edge.arrow !== "--" && (
          <PropertyRow label="Over" hint="How it travels: a connection type">
            {readOnly ? <span className="text-sm">{edge.type ?? "—"}</span> : <TypeCombobox key={`${index}-type`} mode="connection" value={edge.type} onChange={(t) => set({ type: t ?? null })} />}
          </PropertyRow>
        )}
      </Section>
      {handoff && (
        <Section title="Hand-off">
          <p className="text-sm text-ink-2">
            From <b className="font-medium text-ink">{name(handoff.from)}</b> to <b className="font-medium text-ink">{name(handoff.to)}</b>.
          </p>
          {conn ? (
            <div className="flex items-center gap-2 pt-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                Travels on <span className="mono text-xs">{pathToString(conn.source)} {conn.arrow} {pathToString(conn.target)}</span>
                {conn.type ? <span className="text-ink-3"> · {conn.type}</span> : null}
              </span>
              {onShowConnection && (
                <Button size="sm" variant="secondary" onClick={() => onShowConnection(connectionKey(conn))}>
                  Show
                </Button>
              )}
            </div>
          ) : to?.node === "end" ? (
            <p className="pt-1 text-xs text-ink-3">An arrow into an end needs no connection.</p>
          ) : (
            <div className="mt-2 rounded-md border border-warn bg-warn-soft px-2.5 py-2">
              <p className="flex items-start gap-1.5 text-sm text-ink">
                <Icon.Warning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
                No connection joins these two components, so the architecture doesn’t say this can happen.
              </p>
              {!readOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2"
                  icon={<Icon.Plus />}
                  onClick={() => {
                    const [s, t] = edge.arrow === "-->" ? [handoff.to, handoff.from] : [handoff.from, handoff.to];
                    mutate((d) => addConnection(d, s, t, edge.type ? { type: edge.type } : {}));
                  }}
                >
                  Add the connection
                </Button>
              )}
            </div>
          )}
        </Section>
      )}
      <Section title="Between">
        <ul className="flex flex-col">
          <NodeRow flow={flow} id={edge.from} cast={[]} onSelect={onSelect} />
          <NodeRow flow={flow} id={edge.to} cast={[]} onSelect={onSelect} arrow={ARROW_GLYPH[edge.arrow]} />
        </ul>
      </Section>
    </>
  );
}

function GroupForm({ flow, group, mutate, readOnly, onSelect }: { flow: FlowNode; group: FlowGroupDecl; mutate: Mutate; readOnly: boolean; onSelect: (key: string | null) => void }) {
  const members = flow.nodes.filter((n) => n.group === group.id);
  return (
    <>
      <Section title="Group">
        <PropertyRow label="Name">
          <NameInput key={group.name ?? ""} value={group.name} placeholder={group.id} readOnly={readOnly} onCommit={(name) => mutate((d) => setFlowGroup(d, flow.id, group.id, { name }))} />
        </PropertyRow>
        <PropertyRow label="ID">
          <IdInput
            value={group.id}
            taken={[...flow.nodes.map((n) => n.id), ...flow.groups.map((g) => g.id)]}
            readOnly={readOnly}
            onCommit={(id) => {
              if (mutate((d) => setFlowGroup(d, flow.id, group.id, { id }))) onSelect(groupKey(id));
            }}
          />
        </PropertyRow>
        <p className="pl-[100px] text-xs text-ink-3">A group is for readers: a phase, a transaction, the body of a loop. Arrows go to its nodes, never to the group.</p>
      </Section>
      <Section title={`In it · ${members.length}`}>
        <ul className="flex flex-col">
          {members.map((n) => (
            <NodeRow key={n.id} flow={flow} id={n.id} cast={[]} onSelect={onSelect} />
          ))}
        </ul>
      </Section>
    </>
  );
}

function FlowDetails({
  doc,
  flow,
  cast,
  mutate,
  readOnly,
  onSelect,
  onPlay,
  onDeleted,
}: {
  doc: ArchDoc;
  flow: FlowNode;
  cast: readonly Actor[];
  mutate: Mutate;
  readOnly: boolean;
  onSelect: (key: string | null) => void;
  onPlay?: () => void;
  onDeleted: () => void;
}) {
  const order = useMemo(() => flowOrder(flow), [flow]);
  const notes = flow.nodes.filter((n) => n.node === "note");
  return (
    <>
      <Section title="Flow">
        <PropertyRow label="Name">
          <NameInput key={`name-${flow.id}`} value={flow.name} placeholder={flow.id} readOnly={readOnly} onCommit={(name) => mutate((d) => setViewMeta(d, flow.id, { name }))} />
        </PropertyRow>
        <PropertyRow label="ID">
          <IdInput key={`id-${flow.id}`} value={flow.id} taken={allViews(doc).map((x) => x.node.id)} readOnly={readOnly} onCommit={(id) => mutate((d) => setViewMeta(d, flow.id, { id }))} />
        </PropertyRow>
        {onPlay && order.length > 0 && (
          <div className="pt-2">
            <Button size="sm" variant="secondary" icon={<Icon.Play />} onClick={onPlay}>
              Play it
            </Button>
          </div>
        )}
      </Section>
      {cast.length > 0 && (
        <Section title={`Who takes part · ${cast.length}`}>
          <ul className="flex flex-col gap-0.5">
            {cast.map((a) => (
              <li key={a.key} className="flex items-center gap-2 px-1.5 py-1 text-sm">
                <ActorDot actor={a} />
                <span className={cx("min-w-0 flex-1 truncate", a.missing && "text-danger")}>{a.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-3">
                  {flow.nodes.filter((n) => n.actor && pathToString(n.actor) === a.key).length}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={`In order · ${order.length}`}>
        {order.length === 0 ? (
          <p className="text-sm text-ink-3">Nothing yet.</p>
        ) : (
          <ol className="flex flex-col">
            {order.map((id, i) => (
              <NodeRow key={id} flow={flow} id={id} cast={cast} number={i + 1} onSelect={onSelect} />
            ))}
          </ol>
        )}
      </Section>
      {notes.length > 0 && (
        <Section title={`Notes · ${notes.length}`}>
          <ul className="flex flex-col">
            {notes.map((n) => (
              <NodeRow key={n.id} flow={flow} id={n.id} cast={cast} onSelect={onSelect} />
            ))}
          </ul>
        </Section>
      )}
      {!readOnly && (
        <Section title="Danger zone">
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon.Trash />}
            onClick={() => {
              mutate((d) => removeView(d, flow.id));
              onDeleted();
            }}
          >
            Delete flow
          </Button>
        </Section>
      )}
    </>
  );
}
