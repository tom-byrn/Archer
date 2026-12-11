"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "../ui";

const TOKEN =
  /(#.*$)|("(?:[^"\\]|\\.)*")|(@[\w.-]+)|(<->|-->|->|--|~>)|\b(arch|component|plane|layout|view|desc|shape|icon|color|at|size|sequence|alt|opt|loop|par|else|note|over|flow|start|step|decision|end|in|states|state|initial|final|of|entities|entity|on|pk|unique|optional)\b|\b(v\d[\d.]*)\b|(-?\b\d+\b)|(```)/g;
const CLASSES = ["tok-comment", "tok-string", "tok-type", "tok-arrow", "tok-kw", "tok-version", "tok-num", "tok-fence"];

/** One line of Archer source as token-colored spans. */
export function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const at = m.index;
    if (at > last) out.push(line.slice(last, at));
    // Unmatched groups are undefined at runtime, whatever the lib types say.
    const group = m.slice(1).findIndex((g: string | undefined) => g !== undefined);
    out.push(
      <span key={at} className={CLASSES[group]}>
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

const keyOf = (lines: ReadonlySet<number> | null | undefined) =>
  lines && lines.size > 0 ? [...lines].sort((a, b) => a - b).join(",") : "";

/**
 * Read-only view of the document source. Lines that just changed flash, and
 * scroll into view. `focus` spotlights part of the file (the view open next
 * to it: the rest dims), `marked` picks out lines (what's selected, or the
 * step playing); the pane scrolls to whichever moved.
 */
export function SourcePane({
  source,
  title,
  focus,
  marked,
  className,
}: {
  source: string;
  /** A header over the code naming the file. */
  title?: string;
  /** Lines (0-based) to keep lit while the rest dims; the pane scrolls to them when they change. */
  focus?: ReadonlySet<number> | null;
  /** Lines (0-based) to pick out; scrolled into view when they change. */
  marked?: ReadonlySet<number> | null;
  className?: string;
}) {
  const lines = source.replace(/\n$/, "").split("\n");
  const previous = useRef(lines);
  const scroller = useRef<HTMLDivElement>(null);
  const [changed, setChanged] = useState<{ lines: Set<number>; tick: number }>({
    lines: new Set(),
    tick: 0,
  });

  useEffect(() => {
    const next = source.replace(/\n$/, "").split("\n");
    const before = previous.current;
    previous.current = next;
    const diff = new Set<number>();
    next.forEach((l, i) => {
      if (l !== before[i]) diff.add(i);
    });
    if (diff.size === 0 || diff.size === next.length) return;
    setChanged((c) => ({ lines: diff, tick: c.tick + 1 }));
    // Scroll inside the pane only; scrollIntoView would move the page too.
    const el = scroller.current;
    const first = el?.querySelector<HTMLElement>(`[data-line="${Math.min(...diff)}"]`);
    if (el && first) {
      const top = first.offsetTop - el.clientHeight / 2;
      el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [source]);

  // A new focus scrolls to its top (none: the top of the file); marked lines
  // that end up out of sight are brought to the middle.
  const focusKey = keyOf(focus);
  const markedKey = keyOf(marked);
  const shown = useRef({ focus: focusKey, marked: markedKey });
  useEffect(() => {
    const el = scroller.current;
    const was = shown.current;
    shown.current = { focus: focusKey, marked: markedKey };
    if (!el || (was.focus === focusKey && was.marked === markedKey)) return;
    const line = (i: number) => el.querySelector<HTMLElement>(`[data-line="${i}"]`);
    let top = el.scrollTop;
    if (was.focus !== focusKey) {
      const first = focusKey === "" ? null : line(Number(focusKey.split(",")[0]));
      top = first ? Math.max(0, first.offsetTop - 12) : 0;
    }
    if (markedKey !== "") {
      const nums = markedKey.split(",").map(Number);
      const a = line(nums[0]!);
      const b = line(nums[nums.length - 1]!);
      if (a && b) {
        const lo = a.offsetTop;
        const hi = b.offsetTop + b.offsetHeight;
        if (lo < top + 8 || hi > top + el.clientHeight - 8)
          top = Math.max(0, Math.min(lo - 12, (lo + hi) / 2 - el.clientHeight / 2));
      }
    }
    if (Math.abs(top - el.scrollTop) > 1) el.scrollTo({ top, behavior: "smooth" });
  }, [focusKey, markedKey]);

  return (
    // min-w-0: the code scrolls sideways inside the pane rather than widening the grid around it.
    <div className={cx("flex min-w-0 flex-col", className)} style={{ background: "var(--code-bg)" }}>
      {title && (
        <div className="flex h-9 shrink-0 items-center border-b border-line px-4">
          <span className="mono truncate text-xs text-ink-3">{title}</span>
        </div>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
        <pre
          className="mono relative py-3 text-sm leading-[20px]"
          style={{ color: "var(--code-fg)" }}
          aria-label="Document source"
        >
          {lines.map((line, i) => {
            const hit = changed.lines.has(i);
            return (
              <span
                key={hit ? `${i}:${changed.tick}` : i}
                data-line={i}
                className={cx(
                  "landing-source-line",
                  hit && "is-changed",
                  marked?.has(i) && "is-marked",
                  focus && focus.size > 0 && !focus.has(i) && "is-dim",
                )}
              >
                {highlight(line)}
              </span>
            );
          })}
        </pre>
      </div>
    </div>
  );
}
