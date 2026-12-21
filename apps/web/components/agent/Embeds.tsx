"use client";

import { Icon, cx } from "@/components/ui";
import type { ComponentEmbed, DiagramEmbed, DiffEmbed, Embed } from "@/lib/agent/protocol";
import { useIsDark } from "@/lib/useIsDark";

export interface EmbedActions {
  /** Select a component on the architecture canvas. */
  onSelectPath: (path: string) => void;
  /** Open a view (sequence, flow…) by id, or the architecture when undefined. */
  onOpenView: (id: string | undefined) => void;
}

// SVG goes in as an <img>, so nothing in it can script or style the page.
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function DiagramCard({ embed, onOpenView }: { embed: DiagramEmbed; onOpenView: EmbedActions["onOpenView"] }) {
  const dark = useIsDark();
  return (
    <figure className="overflow-hidden rounded-md border border-line bg-surface">
      {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data URL; next/image adds nothing and an <img> keeps the SVG from scripting the page */}
      <img
        src={svgUrl(dark ? embed.svg.dark : embed.svg.light)}
        alt={`Diagram: ${embed.title}`}
        className="block max-h-80 w-full bg-bg object-contain"
      />
      <figcaption className="flex items-center gap-2 border-t border-line px-2.5 py-1.5 text-xs text-ink-2">
        <Icon.Diagram className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{embed.title}</span>
        <button type="button" className="shrink-0 font-medium text-ink hover:underline" onClick={() => onOpenView(embed.view)}>
          {embed.view ? "Open view" : "Show canvas"}
        </button>
      </figcaption>
    </figure>
  );
}

function ComponentCard({ embed, onSelectPath }: { embed: ComponentEmbed; onSelectPath: EmbedActions["onSelectPath"] }) {
  const meta = [
    embed.type,
    embed.children > 0 ? `${embed.children} inside` : null,
    `${embed.connections} connection${embed.connections === 1 ? "" : "s"}`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={() => onSelectPath(embed.path)}
      title={`Select ${embed.path} on the canvas`}
      className="group flex w-full items-start gap-2.5 rounded-md border border-line bg-surface px-2.5 py-2 text-left transition-colors duration-100 hover:border-line-2 hover:bg-surface-2"
    >
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-ink-2 group-hover:bg-surface-3">
        <Icon.Group className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-ink">{embed.name}</span>
          <span className="mono truncate text-xs text-ink-3">{embed.path}</span>
        </span>
        <span className="block text-xs text-ink-3">{meta.join(" · ")}</span>
        {embed.desc && <span className="mt-1 line-clamp-2 block text-xs text-ink-2">{embed.desc}</span>}
      </span>
      <Icon.ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-3 group-hover:text-ink" />
    </button>
  );
}

const SIGN = { added: "+", removed: "−", changed: "~" } as const;
const TONE = { added: "text-accent", removed: "text-danger", changed: "text-warn" } as const;

function DiffCard({ embed, onSelectPath }: { embed: DiffEmbed; onSelectPath: EmbedActions["onSelectPath"] }) {
  const shown = embed.changes.slice(0, 8);
  return (
    <div className="rounded-md border border-line bg-surface text-xs">
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-1.5">
        <Icon.Diff className="h-3.5 w-3.5 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1 truncate font-medium text-ink">{embed.summary}</span>
        <span className="shrink-0 text-ink-3">{embed.counts}</span>
      </div>
      {shown.length > 0 && (
        <ul className="py-1">
          {shown.map((c, i) => (
            <li key={i} className="flex items-center gap-2 px-2.5 py-0.5">
              <span className={cx("mono w-3 shrink-0 text-center font-semibold", TONE[c.kind])}>{SIGN[c.kind]}</span>
              <span className="w-[4.5rem] shrink-0 text-ink-3">{c.what}</span>
              {c.path && c.kind !== "removed" ? (
                <button type="button" className="mono min-w-0 truncate text-left text-ink hover:underline" onClick={() => onSelectPath(c.path!)}>
                  {c.label}
                </button>
              ) : (
                <span className="mono min-w-0 truncate text-ink-2">{c.label}</span>
              )}
            </li>
          ))}
          {embed.changes.length > shown.length && (
            <li className="px-2.5 py-0.5 text-ink-3">and {embed.changes.length - shown.length} more</li>
          )}
        </ul>
      )}
    </div>
  );
}

export function EmbedView({ embed, actions }: { embed: Embed; actions: EmbedActions }) {
  switch (embed.kind) {
    case "diagram":
      return <DiagramCard embed={embed} onOpenView={actions.onOpenView} />;
    case "component":
      return <ComponentCard embed={embed} onSelectPath={actions.onSelectPath} />;
    case "diff":
      return <DiffCard embed={embed} onSelectPath={actions.onSelectPath} />;
  }
}
