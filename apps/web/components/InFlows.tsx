"use client";

import { createContext, useContext } from "react";
import { VIEW_LABELS, flowNodeName, flowNodeOf, flowUses, viewsWith, type ArchDoc, type ConnectionNode } from "@archer/lang";
import { edgeKey } from "@/lib/viewKeys";
import { VIEW_ICONS, viewSize } from "./viewKinds";
import { Chip, Icon, IconButton, Section } from "./ui";

/** How the inspector reaches the document's views; absent outside the editor. */
export interface ViewNav {
  /** Open a view, with something selected in it (a view selection key) when given. */
  open: (id: string, key?: string) => void;
  /** Play a flow from its start. */
  play: (id: string) => void;
}

export const ViewNavContext = createContext<ViewNav | null>(null);

/**
 * "In flows" for a selected connection: every flow with a hand-off that
 * travels on it, with those arrows as chips that open the flow there.
 */
export function ConnectionFlows({ doc, conn }: { doc: ArchDoc; conn: ConnectionNode }) {
  const nav = useContext(ViewNavContext);
  const index = doc.connections.indexOf(conn);
  if (!nav || index < 0) return null;
  const uses = flowUses(doc, index);
  if (uses.length === 0) return null;
  return (
    <Section title="In flows" action={<Chip>{uses.length}</Chip>}>
      <ul className="flex flex-col gap-2 pb-1">
        {uses.map(({ flow, edges }) => (
          <li key={flow.id} className="rounded-lg border border-line px-2.5 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => nav.open(flow.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium hover:text-accent"
              >
                <Icon.Flow className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">{flow.name ?? flow.id}</span>
              </button>
              <IconButton label={`Play ${flow.name ?? flow.id}`} onClick={() => nav.play(flow.id)}>
                <Icon.Play className="text-accent" />
              </IconButton>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {edges.map((i) => {
                const e = flow.edges[i]!;
                const to = flowNodeOf(flow, e.to);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => nav.open(flow.id, edgeKey(i))}
                    title="Open the flow on this arrow"
                    className="flex h-6 max-w-full items-center gap-1 rounded-full bg-accent-soft px-2 text-sm text-ink hover:bg-surface-3"
                  >
                    <span className="truncate">{e.label ?? (to ? flowNodeName(to) : e.to)}</span>
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-3">Click a hand-off to open its flow there.</p>
    </Section>
  );
}

/** "In views" for a selected component: the flows and data models that name it (or anything in it). */
export function ComponentViews({ doc, path }: { doc: ArchDoc; path: string }) {
  const nav = useContext(ViewNavContext);
  if (!nav) return null;
  const views = viewsWith(doc, path.split("."));
  if (views.length === 0) return null;
  return (
    <Section title="In views" action={<Chip>{views.length}</Chip>}>
      <ul className="flex flex-col">
        {views.map((v) => {
          const KindIcon = VIEW_ICONS[v.kind];
          return (
            <li key={v.node.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => nav.open(v.node.id)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-surface-2"
              >
                <KindIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">{v.node.name ?? v.node.id}</span>
                <span className="ml-auto shrink-0 text-xs text-ink-3">
                  {VIEW_LABELS[v.kind].one} · {viewSize(v)}
                </span>
              </button>
              {v.kind === "flow" && (
                <IconButton label={`Play ${v.node.name ?? v.node.id}`} onClick={() => nav.play(v.node.id)}>
                  <Icon.Play className="text-accent" />
                </IconButton>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
