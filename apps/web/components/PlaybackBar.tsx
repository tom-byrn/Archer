"use client";

import { useEffect, type ReactNode } from "react";
import { flowNext, flowNodeName, flowNodeOf, type FlowNode } from "@archer/lang";
import { STEP_MS } from "@/lib/playback";
import { Icon, IconButton, Kbd, SwapIcon, cx } from "./ui";

/**
 * Plays a flow, at the bottom of its canvas: back, play or pause, next, and
 * the step the walk is on. It keeps one size, whatever the step is called. A
 * node with one way on moves on by itself; where several lead on (a decision,
 * a fork) the ways are listed above the bar and it waits for one to be
 * picked. ← and → step by hand, space pauses, 1–9 pick a way.
 */
export function FlowPlayBar({
  flow,
  path,
  playing,
  onWalk,
  onClose,
  mark,
  actorName,
  compact,
}: {
  flow: FlowNode;
  /** Node ids visited so far; the last is the current one. */
  path: string[];
  playing: boolean;
  /**
   * Where the walk is now. The path and whether it is playing change together
   * (a choice moves on and resumes; Back steps and pauses), so they arrive as
   * one update: two callbacks would let the second undo the first.
   */
  onWalk: (walk: { path: string[]; playing: boolean }) => void;
  onClose: () => void;
  /** A node's icon, as its card draws it. */
  mark: (id: string) => ReactNode;
  /** The name of the component that does a node. */
  actorName: (id: string) => string | undefined;
  /** The landing sandbox: no keyboard, no hints. */
  compact?: boolean;
}) {
  const id = path[path.length - 1]!;
  const node = flowNodeOf(flow, id);
  const next = node ? flowNext(flow, id) : [];
  const only = next.length === 1 ? next[0]!.edge.to : undefined;
  const fork = next.length > 1;

  useEffect(() => {
    if (!playing) return;
    if (only === undefined) {
      // The end, or a choice: nothing to wait for.
      if (next.length === 0) onWalk({ path, playing: false });
      return;
    }
    const t = setTimeout(() => onWalk({ path: [...path, only], playing: true }), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, path, only, next.length, onWalk]);

  useEffect(() => {
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const ways = flowNext(flow, id);
      const way = /^[1-9]$/.test(e.key) && ways.length > 1 ? ways[Number(e.key) - 1] : undefined;
      if (way) onWalk({ path: [...path, way.edge.to], playing: true });
      else if (e.key === "ArrowLeft" && path.length > 1) onWalk({ path: path.slice(0, -1), playing: false });
      else if (e.key === "ArrowRight" && only !== undefined) onWalk({ path: [...path, only], playing: false });
      else if (e.key === " " && only !== undefined) onWalk({ path, playing: !playing });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compact, flow, id, path, only, playing, onWalk]);

  if (!node) return null;
  const done = next.length === 0;
  const running = playing && only !== undefined;
  const actor = actorName(id);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex flex-col items-center gap-2 px-14">
      {fork && (
        <div
          role="group"
          aria-label="Which way?"
          className="pointer-events-auto w-[360px] max-w-full rounded-lg border border-line bg-surface p-1 shadow-md"
        >
          <p className="px-2 pb-1 pt-1 text-xs font-medium text-ink-3">Which way?</p>
          {next.map((n, i) => {
            const to = flowNodeOf(flow, n.edge.to);
            return (
              <button
                key={n.index}
                type="button"
                onClick={() => onWalk({ path: [...path, n.edge.to], playing: true })}
                className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink transition-colors hover:bg-surface-2"
              >
                {mark(n.edge.to)}
                <span className="min-w-0 flex-1 truncate">{to ? flowNodeName(to) : n.edge.to}</span>
                {n.edge.label && (
                  <span className="max-w-[40%] shrink-0 truncate rounded-full border border-line px-2 text-xs leading-5 text-ink-2">
                    {n.edge.label}
                  </span>
                )}
                {!compact && i < 9 && <Kbd>{i + 1}</Kbd>}
              </button>
            );
          })}
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Playback"
        className="pointer-events-auto flex w-[360px] max-w-full items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-md"
      >
        <IconButton size="sm" label="Back (←)" disabled={path.length <= 1} onClick={() => onWalk({ path: path.slice(0, -1), playing: false })}>
          <Icon.ChevronLeft />
        </IconButton>
        <button
          type="button"
          aria-label={done ? "Play again" : running ? "Pause" : "Play"}
          title={done ? "Play again" : running ? "Pause (space)" : "Play (space)"}
          disabled={fork}
          onClick={() => onWalk(done ? { path: path.slice(0, 1), playing: true } : { path, playing: !playing })}
          className={cx(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-accent-ink transition-colors hover:bg-accent-hover",
            "disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-ink-3 [&_svg]:h-3.5 [&_svg]:w-3.5",
          )}
        >
          {done ? <Icon.Restart /> : <SwapIcon swapped={running} from={<Icon.Play />} to={<Icon.Pause />} />}
        </button>
        <IconButton size="sm" label="Next (→)" disabled={only === undefined} onClick={() => { if (only !== undefined) onWalk({ path: [...path, only], playing: false }); }}>
          <Icon.ChevronRight />
        </IconButton>
        <span className="mx-1 h-4 w-px shrink-0 bg-line" />
        <div className="flex min-w-0 flex-1 items-center gap-2 px-1" aria-live="polite">
          {mark(id)}
          <span className="min-w-0 truncate text-sm font-medium text-ink">{flowNodeName(node)}</span>
          {(done || actor) && (
            <span className="ml-auto max-w-[40%] shrink-0 truncate pl-1 text-xs text-ink-3">{done ? "End" : actor}</span>
          )}
        </div>
        <span className="mx-1 h-4 w-px shrink-0 bg-line" />
        <IconButton size="sm" label={compact ? "Stop playing" : "Stop playing (esc)"} onClick={onClose}>
          <Icon.Close />
        </IconButton>
      </div>
    </div>
  );
}
