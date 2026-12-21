import { flowActors, remapFlowPaths } from "./flow";
import {
  pathToString,
  type ArchDoc,
  type FlowNode,
  type ModelNode,
  type ViewKind,
  type ViewNode,
} from "./types";

/**
 * Views (spec §6): the diagrams a document holds besides its architecture —
 * flows (what happens, step by step) and data models (what a store holds).
 * They share one id namespace, so `id` alone names a view.
 */

export interface ViewRef {
  kind: ViewKind;
  node: ViewNode;
}

export const VIEW_KINDS: readonly ViewKind[] = ["flow", "entities"];

/** What each kind is called, for people: menus, the switcher, messages. */
export const VIEW_LABELS: Record<ViewKind, { one: string; many: string }> = {
  flow: { one: "flow", many: "Flows" },
  entities: { one: "data model", many: "Data models" },
};

/** Every view, kind by kind in canonical order, each kind in document order. */
export function allViews(doc: ArchDoc): ViewRef[] {
  return [
    ...doc.flows.map((node) => ({ kind: "flow" as const, node })),
    ...doc.models.map((node) => ({ kind: "entities" as const, node })),
  ];
}

export function findView(doc: ArchDoc, id: string): ViewRef | undefined {
  return allViews(doc).find((v) => v.node.id === id);
}

export function viewsOf<K extends ViewKind>(doc: ArchDoc, kind: K): K extends "flow" ? FlowNode[] : ModelNode[];
export function viewsOf(doc: ArchDoc, kind: ViewKind): ViewNode[] {
  return kind === "flow" ? doc.flows : doc.models;
}

export const viewName = (v: ViewNode): string => v.name ?? v.id;

/** The components a view names: the ones a flow's nodes are done by, the store a model is on. */
export function viewComponents(v: ViewRef): string[][] {
  if (v.kind === "flow") return flowActors(v.node as FlowNode);
  return (v.node as ModelNode).on ? [(v.node as ModelNode).on!] : [];
}

/** Views a component (or anything nested in it) takes part in. */
export function viewsWith(doc: ArchDoc, path: readonly string[]): ViewRef[] {
  const key = pathToString(path);
  return allViews(doc).filter((v) =>
    viewComponents(v).some((p) => {
      const k = pathToString(p);
      return k === key || k.startsWith(`${key}.`);
    }),
  );
}

/** The ids a view's diagram can place: a flow's nodes, a model's entities. */
export function placeableIds(doc: ArchDoc, viewId: string): Set<string> {
  const v = findView(doc, viewId);
  if (!v) return new Set();
  if (v.kind === "flow") return new Set((v.node as FlowNode).nodes.map((n) => n.id));
  return new Set((v.node as ModelNode).entities.map((e) => e.id));
}

/** Placed positions for one view, by node id. */
export function viewPositions(doc: ArchDoc, viewId: string): Map<string, [number, number]> {
  return new Map(doc.viewLayout.filter((e) => e.view === viewId).map((e) => [e.node, e.at]));
}

/**
 * Rewrite every component path views name, in place (a rename, a move).
 * `remap` returns null for a component that's gone: a flow's nodes stay,
 * done by no component, and a data model forgets what it was on.
 */
export function remapViewPaths(doc: ArchDoc, remap: (path: string[]) => string[] | null): void {
  remapFlowPaths(doc, remap);
  for (const m of doc.models) {
    if (!m.on) continue;
    const to = remap(m.on);
    if (to) m.on = to;
    else delete m.on;
  }
}
