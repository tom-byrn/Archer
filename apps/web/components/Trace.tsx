"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TraceDirection } from "@/lib/deepLink";
import { Icon, IconButton, Kbd, Section, Segmented, SwapIcon } from "./ui";

/** A trace from one component, as the editor and the share viewer hold it (lib/reach.ts lights it). */
export interface Trace {
  path: string;
  direction: TraceDirection;
}

/** Each way a trace can run: its name, what it lights, and its icon. */
export const TRACE_WAYS: Record<
  TraceDirection,
  { label: string; title: string; icon: (p: { className?: string }) => ReactNode }
> = {
  up: { label: "Upstream", title: "What reaches it, against the arrows", icon: Icon.ArrowUp },
  down: { label: "Downstream", title: "What it reaches, following the arrows", icon: Icon.ArrowDown },
  both: { label: "Both", title: "Upstream and downstream", icon: Icon.ArrowsUpDown },
};
const ORDER: TraceDirection[] = ["up", "down", "both"];

const components = (n: number) => `${n} component${n === 1 ? "" : "s"}`;

/** The inspector's control for the component it shows. */
export interface TraceControl {
  /** What's traced from it and how many components that found; null when nothing is. */
  current: { direction: TraceDirection; found: number } | null;
  /** Trace this way, or stop (null). */
  onChange: (direction: TraceDirection | null) => void;
}

/** "Trace" in a component's read-only inspector: upstream, downstream or both, and what it found. */
export function TraceSection({ current, onChange }: TraceControl) {
  const on = current?.direction;
  return (
    <Section title="Trace">
      <Segmented<TraceDirection | "off">
        label="Trace"
        value={on ?? "off"}
        options={ORDER.map((d) => ({ value: d, label: TRACE_WAYS[d].label, title: TRACE_WAYS[d].title }))}
        onChange={(d) => onChange(d === "off" || d === on ? null : d)}
      />
      <p className="pt-1.5 text-sm text-ink-3">
        {current
          ? current.found === 0
            ? "Nothing found that way."
            : `${components(current.found)} found, lit on the canvas.`
          : "Light what it depends on, what depends on it, or both."}
      </p>
    </Section>
  );
}

/**
 * Laid over the bottom of the canvas while a trace is on: what's traced, how
 * many components it found, a link to it, and the way out.
 */
export function TraceBar({
  name,
  direction,
  found,
  link,
  onClose,
}: {
  /** The traced component's display name. */
  name: string;
  direction: TraceDirection;
  found: number;
  /** The URL that reopens this trace. */
  link: () => string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const what = direction === "down" ? "Downstream of" : direction === "up" ? "Upstream of" : "Up and downstream of";
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center p-3">
      <div
        role="status"
        className="pointer-events-auto flex h-10 max-w-full items-center gap-2 rounded-xl border border-line bg-surface pl-3 pr-1.5 shadow-md"
      >
        <Icon.Trace className="h-4 w-4 shrink-0 text-accent" />
        <span className="min-w-0 truncate text-sm">
          <b>
            {what} {name}
          </b>
          <span className="text-ink-2"> · {found === 0 ? "nothing found" : components(found)}</span>
        </span>
        <span className="hidden items-center gap-1 pl-1 text-xs text-ink-3 md:flex">
          <Kbd>esc</Kbd> to stop
        </span>
        <IconButton
          label="Copy link to here"
          onClick={() =>
            void navigator.clipboard.writeText(link()).then(() => {
              setCopied(true);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setCopied(false), 1200);
            })
          }
        >
          <SwapIcon swapped={copied} from={<Icon.Link />} to={<Icon.Check />} />
        </IconButton>
        <IconButton label="Stop tracing (esc)" onClick={onClose}>
          <Icon.Close />
        </IconButton>
      </div>
    </div>
  );
}
