import type { ReactNode } from "react";
import { sequenceMessages, type ArchDoc, type ViewKind, type ViewRef } from "@archer/lang";
import { Icon } from "./ui";

/**
 * How each kind of view shows up wherever views are listed: the editor's
 * switcher, "In views", the command palette and the landing sandbox's tabs.
 * Kept apart from ViewSwitcher so a page can name views without loading it.
 */
export const VIEW_ICONS: Record<ViewKind, (p: { className?: string }) => ReactNode> = {
  sequence: Icon.Sequence,
  flow: Icon.Flow,
  states: Icon.States,
  entities: Icon.Entities,
};

/** "9 steps", "6 nodes", "4 states", "3 entities". */
export function viewSize(v: ViewRef): string {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (v.kind === "sequence") return n(sequenceMessages(v.node as ArchDoc["sequences"][number]).length, "step");
  if (v.kind === "flow") return n((v.node as ArchDoc["flows"][number]).nodes.length, "node");
  if (v.kind === "states") return n((v.node as ArchDoc["machines"][number]).states.length, "state");
  return (v.node as ArchDoc["models"][number]).entities.length === 1
    ? "1 entity"
    : `${(v.node as ArchDoc["models"][number]).entities.length} entities`;
}
