import type { ReactNode } from "react";
import type { ArchDoc, ViewKind, ViewRef } from "@archer/lang";
import { Icon } from "./ui";

/**
 * How each kind of view shows up wherever views are listed: the editor's
 * switcher, "In views", the command palette and the landing sandbox's tabs.
 * Kept apart from ViewSwitcher so a page can name views without loading it.
 */
export const VIEW_ICONS: Record<ViewKind, (p: { className?: string }) => ReactNode> = {
  flow: Icon.Flow,
  entities: Icon.Entities,
};

/** "9 steps", "3 entities". */
export function viewSize(v: ViewRef): string {
  if (v.kind === "flow") {
    const steps = (v.node as ArchDoc["flows"][number]).nodes.filter((n) => n.node !== "note").length;
    return steps === 1 ? "1 step" : `${steps} steps`;
  }
  const entities = (v.node as ArchDoc["models"][number]).entities.length;
  return entities === 1 ? "1 entity" : `${entities} entities`;
}
