"use client";

import { useState } from "react";
import { VIEW_LABELS, allViews, planeTree, resolveColor, type ArchDoc, type ComponentNode, type PlaneNode } from "@archer/lang";
import type { UserLibrary } from "@/lib/userLibrary";
import { Glyph } from "./nodes";
import { Icon, cx } from "./ui";
import { VIEW_ICONS } from "./viewKinds";
import type { EditorView } from "./ViewSwitcher";

const row = (active: boolean) => cx(
    "flex h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-left font-medium transition-colors",
    active ? "bg-surface-3 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
  );

export function ComponentTree({ doc, selected, library, onGo }: {
  doc: ArchDoc;
  selected: string | null;
  library?: UserLibrary;
  onGo: (path: string) => void;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  function branch(
    scope: ArchDoc | ComponentNode,
    prefix: string,
    depth: number,
    plane?: PlaneNode,
    tree = planeTree("children" in scope ? { components: scope.children, planes: scope.planes } : scope),
  ): React.ReactNode {
    return tree.itemsOn(plane).map(item => {
      const path = prefix + item.id;
      const group = item.kind === "plane";
      const expandable = group ? tree.itemsOn(item).length > 0 : item.children.length + item.planes.length > 0;
      const active = selected === path;
      const custom = library?.items.find(t => t.tag === item.type);
      return (
        <div key={path}>
          <div className={row(active)} style={{ paddingLeft: 5 + Math.min(depth, 4) * 13, gap: 2 }}>
            {expandable ? (
              <button type="button" className="rounded p-0.5 hover:bg-line-2" aria-label={`Toggle ${item.name ?? item.id}`}
                aria-expanded={!closed.has(path)} onClick={() => {
                  const next = new Set(closed);
                  if (!next.delete(path)) next.add(path);
                  setClosed(next);
                }}>
                <Icon.ChevronRight className={cx("size-3", !closed.has(path) && "rotate-90")} />
              </button>
            ) : <span className="w-4 shrink-0" />}
            <button type="button" title={path} aria-current={active} onClick={() => onGo(path)}
              className="flex h-full min-w-0 flex-1 items-center gap-2.5">
              {group ? <Icon.Group className="size-4 shrink-0" /> :
                <Glyph tag={item.type} icon={item.icon} color={resolveColor(item.color) ?? custom?.color}
                  glyph={custom?.glyph} size={17} className="shrink-0" />}
              <span className="truncate">{item.name ?? item.id}</span>
            </button>
          </div>
          {expandable && !closed.has(path) && (group
            ? branch(scope, prefix, depth + 1, item, tree)
            : branch(item, path + ".", depth + 1))}
        </div>
      );
    });
  }
  return <>{branch(doc, "", 0)}</>;
}

export function Explorer({ doc, view, showKinds = false, selected, library, onView, onGo, onSearch, onLibrary }: {
  doc: ArchDoc;
  view: EditorView;
  showKinds?: boolean;
  selected: string | null;
  library: UserLibrary;
  onView: (view: EditorView) => void;
  onGo: (path: string) => void;
  onSearch: () => void;
  onLibrary?: () => void;
}) {
  return (
    <aside aria-label="Explorer" className="hidden w-[228px] shrink-0 flex-col border-r border-line bg-surface px-3 py-4 lg:flex">
      <button type="button" className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-ink-2 hover:border-line-2" onClick={onSearch}>
        <Icon.Search />Find component
      </button>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <h2 className="eyebrow mx-2 mt-4 mb-2">Views</h2>
        <button type="button" className={row(view.kind === "architecture")} onClick={() => onView({ kind: "architecture" })}>
          <Icon.Diagram />Architecture
        </button>
        {allViews(doc).map(({ kind, node }) => {
          const Symbol = VIEW_ICONS[kind];
          return <button type="button" key={node.id} className={row(view.kind !== "architecture" && view.id === node.id)}
            onClick={() => onView({ kind, id: node.id })}>
            <Symbol className="size-4 shrink-0" /><span className="truncate">{showKinds ? VIEW_LABELS[kind].one.replace(/^./, c => c.toUpperCase()) : node.name ?? node.id}</span>
          </button>;
        })}
        <h2 className="eyebrow mt-4 mb-2 border-t border-line px-2 pt-5">Explorer</h2>
        <ComponentTree doc={doc} selected={view.kind === "architecture" ? selected : null} library={library} onGo={onGo} />
      </div>
      {onLibrary && <button type="button" className={row(false)} onClick={onLibrary}><Icon.Plus />Component library</button>}
    </aside>
  );
}
