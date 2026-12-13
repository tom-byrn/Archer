"use client";

import type { SandboxTab } from "@/lib/sandboxTabs";
import { VIEW_ICONS } from "../viewKinds";
import { Icon, cx } from "../ui";

/**
 * The sandbox header's tabs. Below `sm` only the open one keeps its label, so
 * all of them fit a phone.
 */
export function SandboxTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: SandboxTab[];
  active: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Views of this document"
      className="landing-tabs flex min-w-0 flex-1 items-center overflow-x-auto px-1 sm:px-2"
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
            onClick={() => onChange(t.id)}
            className={cx(
              "flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors max-sm:grow lg:px-3",
              on ? "bg-surface-3 text-ink" : "text-ink-3",
              !on && "hover:bg-surface-2 hover:text-ink",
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
