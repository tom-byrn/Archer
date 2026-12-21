"use client";

import { useEffect } from "react";
import { flowNext, flowNodeName, flowNodeOf, type FlowNode } from "@archer/lang";
import { choiceLabel, STEP_MS } from "@/lib/playback";
import { Button, Icon, IconButton, cx } from "./ui";

/**
 * Plays a flow: a bar at the bottom of whichever canvas the walk is shown on
 * (the flow's own, or the architecture). A node with one way on moves on by
 * itself; where several lead on (a decision, a fork) it waits for you to
 * pick. ← and → step by hand.
 */
export function FlowPlayBar({
  flow,
  path,
  playing,
  onWalk,
  onClose,
  switchLabel,
  onSwitch,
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
  /** Take the walk to the other canvas ("On the architecture", "Open the flow"). */
  switchLabel?: string;
  onSwitch?: () => void;
  /** The name of the component doing the current node. */
  actorName?: string;
  /** The landing sandbox: no keyboard, no hints. */
  compact?: boolean;
}) {
  const id = path[path.length - 1]!;
  const node = flowNodeOf(flow, id);
  const next = node ? flowNext(flow, id) : [];
  const only = next.length === 1 ? next[0]!.edge.to : undefined;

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
      if (e.key === "ArrowLeft" && path.length > 1) onWalk({ path: path.slice(0, -1), playing: false });
      else if (e.key === "ArrowRight" && only !== undefined) onWalk({ path: [...path, only], playing: false });
      else if (e.key === " " && only !== undefined) onWalk({ path, playing: !playing });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compact, path, only, playing, onWalk]);

  if (!node) return null;
  const done = next.length === 0;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center p-3">
      <div
        role="toolbar"
        aria-label="Playback"
        className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pl-1.5 pr-2 shadow-md"
      >
        <IconButton label="Back to the start" disabled={path.length <= 1} onClick={() => onWalk({ path: path.slice(0, 1), playing: false })}>
          <Icon.Restart />
        </IconButton>
        <IconButton label="Back (←)" disabled={path.length <= 1} onClick={() => onWalk({ path: path.slice(0, -1), playing: false })}>
          <Icon.ChevronLeft />
        </IconButton>
        <button
          type="button"
          aria-label={done ? "Play again" : playing ? "Pause" : "Play"}
          onClick={() => {
            if (done) onWalk({ path: path.slice(0, 1), playing: true });
            else onWalk({ path, playing: !playing });
          }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-colors hover:bg-accent-hover"
        >
          {done ? <Icon.Restart className="h-3.5 w-3.5" /> : playing && only !== undefined ? <Icon.Pause className="h-3.5 w-3.5" /> : <Icon.Play className="h-3.5 w-3.5" />}
        </button>
        <IconButton label="Next (→)" disabled={only === undefined} onClick={() => { if (only !== undefined) onWalk({ path: [...path, only], playing: false }); }}>
          <Icon.ChevronRight />
        </IconButton>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-line" />
        <div className="flex min-w-0 flex-col px-1 leading-tight">
          <span className="truncate text-sm font-medium text-ink">
            <span className="tabular-nums text-ink-3">{path.length} · </span>
            {flowNodeName(node)}
          </span>
          <span className="truncate text-xs text-ink-3">
            {next.length > 1 ? "Which way?" : done ? (node.node === "end" ? "The flow ends here" : "Nothing follows") : actorName ?? flow.name ?? flow.id}
          </span>
        </div>
        {next.length > 1 && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {next.map((n) => (
              <Button key={n.index} size="sm" variant="secondary" className={cx("max-w-[220px]")} onClick={() => onWalk({ path: [...path, n.edge.to], playing: true })}>
                <span className="truncate">{choiceLabel(flow, n)}</span>
              </Button>
            ))}
          </div>
        )}
        {onSwitch && switchLabel && (
          <Button size="sm" variant="ghost" className="shrink-0" onClick={onSwitch}>
            {switchLabel}
          </Button>
        )}
        <IconButton label="Stop playing (esc)" onClick={onClose}>
          <Icon.Close />
        </IconButton>
      </div>
    </div>
  );
}
