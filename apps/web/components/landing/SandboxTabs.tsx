"use client";

import Link from "next/link";
import type { SandboxTab } from "@/lib/sandboxTabs";
import { VIEW_ICONS } from "../viewKinds";
import { Button, Icon, buttonCls, cx } from "../ui";

/**
 * The sandbox header's tabs. Below `sm` only the open one keeps its label, so
 * all of them fit a phone. Without `onChange` they're inert (the placeholder
 * shown while the sandbox loads).
 */
function SandboxTabs({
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
            tabIndex={onChange ? undefined : -1}
            onClick={() => onChange?.(t.id)}
            className={cx(
              "flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors max-sm:grow lg:px-3",
              on ? "bg-surface-3 text-ink" : "text-ink-3",
              onChange && !on && "hover:bg-surface-2 hover:text-ink",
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

export function SandboxHeader({ tabs, active, onChange, onReset, showSource, onSource }: {
  tabs: SandboxTab[];
  active: string | null;
  onChange?: (id: string | null) => void;
  onReset?: () => void;
  showSource?: boolean;
  onSource?: () => void;
}) {
  return (
    <div className="flex flex-col border-b border-line md:flex-row md:items-center md:py-2.5">
      <div className="flex min-w-0 flex-1 py-2 md:py-0">
        <SandboxTabs tabs={tabs} active={active} onChange={onChange} />
      </div>
      <div className="flex items-center justify-between gap-1 border-line px-2 max-md:border-t max-md:py-1 md:border-l">
        <Button size="sm" variant={showSource ? "secondary" : "ghost"} icon={<Icon.Code />}
          aria-pressed={!!showSource} disabled={!onSource} onClick={onSource}>
          Source
        </Button>
        <Button variant="ghost" size="sm" icon={<Icon.Reset />} aria-label="Reset"
          title="Back to the original sample" disabled={!onReset} onClick={onReset}>
          <span className="md:max-lg:hidden">Reset</span>
        </Button>
        <Link href="/language/examples" className={buttonCls("ghost", "sm")} aria-label="See more examples">
          <span className="md:max-lg:hidden">Examples</span>
          <Icon.ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
