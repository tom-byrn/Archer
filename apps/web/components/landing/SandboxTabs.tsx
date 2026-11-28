"use client";

import { VIEW_LABELS, allViews, type ArchDoc, type ViewKind } from "@archer/lang";
import { VIEW_ICONS } from "../viewKinds";
import { Icon, cx } from "../ui";

export interface SandboxTab {
  /** The view's id; null for the architecture. */
  id: string | null;
  kind: ViewKind | "architecture";
  label: string;
  title: string;
}

const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/**
 * The architecture, then each of the document's views, named for its kind
 * ("Sequence", "State machine"): on the landing page what a visitor needs to
 * see is which kinds of diagram there are. Two of a kind go by their names.
 */
export function sandboxTabs(doc: ArchDoc): SandboxTab[] {
  const views = allViews(doc);
  return [
    { id: null, kind: "architecture", label: "Architecture", title: "The components and their connections" },
    ...views.map((v): SandboxTab => {
      const name = v.node.name ?? v.node.id;
      const kind = capital(VIEW_LABELS[v.kind].one);
      const alone = views.filter((x) => x.kind === v.kind).length === 1;
      return { id: v.node.id, kind: v.kind, label: alone ? kind : name, title: `${kind}: ${name}` };
    }),
  ];
}

/**
 * The sandbox header's tabs. Below `sm` only the open one keeps its label, so
 * all of them fit a phone. Without `onChange` they're inert (the placeholder
 * shown while the sandbox loads).
 */
export function SandboxTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: SandboxTab[];
  active: string | null;
  onChange?: (id: string | null) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Views of this document"
      className="landing-tabs flex min-w-0 flex-1 items-stretch overflow-x-auto px-2"
    >
      {tabs.map((t) => {
        const on = t.id === active;
        const TabIcon = t.kind === "architecture" ? Icon.Diagram : VIEW_ICONS[t.kind];
        return (
          <button
            key={t.id ?? ""}
            type="button"
            role="tab"
            aria-selected={on}
            title={t.title}
            tabIndex={onChange ? undefined : -1}
            onClick={() => onChange?.(t.id)}
            className={cx(
              "flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-sm transition-colors duration-100 sm:px-3",
              on ? "border-accent text-ink" : "border-transparent text-ink-3",
              onChange && !on && "hover:text-ink",
            )}
          >
            <TabIcon className={cx("h-3.5 w-3.5 shrink-0", on && "text-accent")} />
            <span className={cx("whitespace-nowrap", !on && "sr-only sm:not-sr-only")}>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
