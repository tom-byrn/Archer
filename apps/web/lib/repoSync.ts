/**
 * Repo sync rules shared by the server (lib/server/repoSync.ts) and the
 * editor. A document stored in a repository has three versions of its
 * architecture:
 *
 *   base    the file as Archer last imported or published it (`repo.base`)
 *   draft   the document itself (`documents.source`, with its layout)
 *   head    the file on the branch right now
 *
 * The file only ever holds architecture: canonical form, no layout block.
 * Layout lives in Archer, so moving boxes around never needs a commit.
 * Everything here is pure; see docs/repo-sync.md for the whole model.
 */

import {
  autoLayout,
  diffDocs,
  format,
  isEmptyDiff,
  mergeDocs,
  mergeForDiff,
  parse,
  summarizeDiff,
  type ArchDoc,
  type ChangeKind,
  type ConnectionNode,
  type DiffSummary,
  type DocDiff,
  type MergeConflict,
} from "@archer/lang";
import { componentLink } from "./deepLink";
import type { DiffMarks } from "./svg";

/** What the repository file holds for a document: canonical form, layout stripped. */
export const fileSource = (source: string): string => format(parse(source).doc, { stripLayout: true });

/** Whether two sources describe the same architecture (layout, formatting and order aside). */
export const sameArchitecture = (a: string, b: string): boolean =>
  isEmptyDiff(diffDocs(parse(a).doc, parse(b).doc));

/** The architectural changes the draft makes to `base` (layout moves never count). */
export const draftDiff = (base: string, draft: string): DocDiff => diffDocs(parse(base).doc, parse(draft).doc);

export type SyncPlan =
  /** The new file has the architecture Archer already has as base: just move base. */
  | { action: "adopt" }
  /** No draft: the document becomes the new file. */
  | { action: "fast-forward"; source: string }
  /** Draft and file changed different things: the document becomes their merge. */
  | { action: "merge"; source: string }
  /** Both changed the same things: the user decides. */
  | { action: "conflict"; conflicts: string[] };

/** "api: changed desc on both sides", "web -> api: points at a component the other side removed" */
export function conflictLine(c: MergeConflict): string {
  if (c.kind !== "connection") return `${c.path}: ${c.reason}`;
  const [source, arrow, target] = c.path.split("|"); // connectionKey()
  return `${source} ${arrow} ${target}: ${c.reason}`;
}

/**
 * What to do with a newer version of the file (`head`, raw file text) given
 * the document (`draft`, with layout) and the version it was based on
 * (`base`: file source, or null when the document never had one).
 * Returned sources still need the write gate and layout (prepareSource).
 */
export function planSync({ base, draft, head }: { base: string | null; draft: string; head: string }): SyncPlan {
  if (sameArchitecture(head, draft)) return { action: "adopt" }; // e.g. our own pull request merged
  if (base !== null && sameArchitecture(head, base)) return { action: "adopt" }; // only formatting/comments changed
  const baseDoc = base !== null ? parse(base).doc : { ...parse(draft).doc, components: [], planes: [], connections: [], sequences: [], flows: [], machines: [], models: [], layout: [], viewLayout: [] };
  const draftDoc = parse(draft).doc;
  if (base !== null && isEmptyDiff(diffDocs(baseDoc, draftDoc))) return { action: "fast-forward", source: head };
  const merged = mergeDocs(baseDoc, draftDoc, parse(head).doc);
  if (merged.conflicts.length > 0) return { action: "conflict", conflicts: merged.conflicts.map(conflictLine) };
  return { action: "merge", source: format(merged.doc) };
}

/**
 * Settle a conflict: merge draft and head again, giving `prefer`'s side every
 * conflicting item. Changes that didn't conflict are kept from both sides.
 */
export function resolveMerge({
  base,
  draft,
  head,
  prefer,
}: {
  base: string | null;
  draft: string;
  head: string;
  prefer: "draft" | "head";
}): string {
  const draftDoc = parse(draft).doc;
  const headDoc = parse(head).doc;
  const baseDoc = base !== null ? parse(base).doc : { ...draftDoc, components: [], planes: [], connections: [], sequences: [], flows: [], machines: [], models: [], layout: [], viewLayout: [] };
  const merged = prefer === "draft" ? mergeDocs(baseDoc, draftDoc, headDoc) : mergeDocs(baseDoc, headDoc, draftDoc);
  return format(merged.doc);
}

/* ------------------------------------------------------------- Status (UI) */

/** The sync fields of `documents.repo` the editor reads (see convex/schema.ts). */
export interface StoredFile {
  owner: string;
  name: string;
  branch: string;
  path: string;
  base?: { commit: string; blob: string; source: string; at: number };
  pr?: { number: number; url: string; branch: string; openedAt: number };
  incoming?: {
    commit: string;
    blob: string;
    source: string;
    author?: string;
    message?: string;
    url?: string;
    conflicts: string[];
    at: number;
  };
  problem?: { message: string; commit?: string; at: number };
  checkedAt?: number;
}

export type SyncStatus =
  /** Linked, but the file doesn't exist yet: the first publish creates it. */
  | { kind: "new" }
  | { kind: "synced" }
  /** Unpublished changes. */
  | { kind: "draft"; summary: DiffSummary; diff: DocDiff }
  /** The branch changed the same things as the draft. */
  | { kind: "conflict" };

export function syncStatus(file: StoredFile, source: string): SyncStatus {
  if (file.incoming) return { kind: "conflict" };
  if (!file.base) return { kind: "new" };
  const diff = draftDiff(file.base.source, source);
  return isEmptyDiff(diff) ? { kind: "synced" } : { kind: "draft", summary: summarizeDiff(diff), diff };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "2 components added, 1 changed, 1 plane added, 1 connection removed" */
export function describeChanges(s: DiffSummary): string {
  const parts: string[] = [];
  if (s.added) parts.push(`${plural(s.added, "component")} added`);
  if (s.removed) parts.push(`${plural(s.removed, "component")} removed`);
  if (s.changed) parts.push(`${plural(s.changed, "component")} changed`);
  if (s.planesAdded) parts.push(`${plural(s.planesAdded, "plane")} added`);
  if (s.planesRemoved) parts.push(`${plural(s.planesRemoved, "plane")} removed`);
  if (s.planesChanged) parts.push(`${plural(s.planesChanged, "plane")} changed`);
  const conns: string[] = [];
  if (s.connectionsAdded) conns.push(`${s.connectionsAdded} added`);
  if (s.connectionsRemoved) conns.push(`${s.connectionsRemoved} removed`);
  if (s.connectionsChanged) conns.push(`${s.connectionsChanged} changed`);
  if (conns.length) {
    const n = s.connectionsAdded + s.connectionsRemoved + s.connectionsChanged;
    parts.push(`${n === 1 ? "connection" : "connections"} ${conns.join(", ")}`);
  }
  // Summaries stored before views existed have no view counts.
  if (s.viewsAdded) parts.push(`${plural(s.viewsAdded, "view")} added`);
  if (s.viewsRemoved) parts.push(`${plural(s.viewsRemoved, "view")} removed`);
  if (s.viewsChanged) parts.push(`${plural(s.viewsChanged, "view")} changed`);
  return parts.length ? parts.join(", ") : "no architectural changes";
}

/** Total number of changed components, planes, connections and sequences. */
export const changeCount = (s: DiffSummary): number =>
  (s.viewsAdded ?? 0) +
  (s.viewsRemoved ?? 0) +
  (s.viewsChanged ?? 0) +
  s.added +
  s.removed +
  s.changed +
  s.planesAdded +
  s.planesRemoved +
  s.planesChanged +
  s.connectionsAdded +
  s.connectionsRemoved +
  s.connectionsChanged;

const FIELD_WORDS: Record<string, string> = {
  desc: "description",
  src: "sources",
  payloads: "payloads",
  name: "name",
  type: "type",
  plane: "plane",
  use: "file",
};

/** Default commit message / pull request title for publishing `diff`. */
export function publishTitle(diff: DocDiff, path: string): string {
  const s = summarizeDiff(diff);
  const only = (kind: "added" | "removed" | "changed") => {
    const list = diff.components.filter((c) => c.kind === kind);
    return list.length > 0 && list.length <= 2 && changeCount(s) === list.length ? list.map((c) => c.path) : null;
  };
  const added = only("added");
  if (added) return `Add ${added.join(" and ")} to ${path}`;
  const removed = only("removed");
  if (removed) return `Remove ${removed.join(" and ")} from ${path}`;
  const changed = diff.components.filter((c) => c.kind === "changed");
  if (changed.length === 1 && changeCount(s) === 1)
    return `Update the ${changed[0]!.fields?.map((f) => FIELD_WORDS[f] ?? f).join(" and ")} of ${changed[0]!.path} in ${path}`;
  if (diff.title && changeCount(s) === 0) return `Rename the architecture to "${diff.title.to}"`;
  return `Update ${path}: ${describeChanges(s)}`;
}

/** Pull request body: the changes, component by component. */
export function publishBody(diff: DocDiff, editorUrl: string): string {
  const lines: string[] = [];
  if (diff.title) lines.push(`- Renamed "${diff.title.from}" → "${diff.title.to}"`);
  for (const c of diff.components)
    lines.push(
      c.kind === "changed"
        ? `- \`${c.path}\`: changed ${c.fields?.join(", ")}`
        : `- \`${c.path}\`: ${c.kind}`,
    );
  for (const p of diff.planes)
    lines.push(
      p.kind === "changed"
        ? `- plane \`${p.path}\`: changed ${p.fields?.join(", ")}`
        : `- plane \`${p.path}\`: ${p.kind}`,
    );
  for (const c of diff.connections) {
    const conn = c.connection;
    lines.push(`- \`${conn.source.join(".")} ${conn.arrow} ${conn.target.join(".")}\`: ${c.kind}`);
  }
  for (const v of diff.views) lines.push(`- ${v.view === "sequence" ? "sequence" : v.view === "flow" ? "flow" : v.view === "states" ? "state machine" : "data model"} \`${v.id}\`: ${v.kind}`);
  return [
    "Architecture changes published from Archer.",
    "",
    ...(lines.length ? lines : ["- No architectural changes (formatting only)."]),
    "",
    `Edit it on the canvas: ${editorUrl}`,
  ].join("\n");
}

/* ------------------------------------------- Pull request walkthrough */

/** How the webhook finds a document's walkthrough comment on a pull request again. */
export const walkthroughMarker = (documentId: string): string => `<!-- archer:walkthrough ${documentId} -->`;

const emptyLike = (d: ArchDoc): ArchDoc => ({ ...d, components: [], planes: [], connections: [], sequences: [], flows: [], machines: [], models: [], layout: [], viewLayout: [] });

/** What `head` changes in `base` (null: the file is new). */
export function fileDiff(base: string | null, head: string): DocDiff {
  const next = parse(head).doc;
  return diffDocs(base === null ? emptyLike(next) : parse(base).doc, next);
}

/**
 * `to` with `from`'s positions, as an import keeps them (`mergeLayout`):
 * each item keeps its place unless it now sits on another plane, where it
 * is placed afresh.
 */
function borrowLayout(from: ArchDoc, to: ArchDoc): ArchDoc {
  const d = diffDocs(from, to);
  const moved = new Set([...d.components, ...d.planes].filter((c) => c.fields?.includes("plane")).map((c) => c.path));
  const layout = from.layout.map((e) => {
    if (!moved.has(e.path.join("."))) return e;
    const { at: _moved, ...rest } = e;
    return rest;
  });
  return { ...to, layout };
}

/**
 * The diagram of a change to the file, drawn the way the editor's diff mode
 * draws one (`mergeForDiff`): `head`, with what it removed from `base` put
 * back, and every change marked. The files have no layout, so both borrow
 * the document's (`document`, the stored source); what it doesn't place is
 * placed around the rest. `base` is null when the file is new.
 */
export function changeDiagram(document: string, base: string | null, head: string): { source: string; diff: DiffMarks } {
  const positions = parse(document).doc;
  const next = parse(head).doc;
  const merged = mergeForDiff(
    borrowLayout(positions, base === null ? emptyLike(next) : parse(base).doc),
    borrowLayout(positions, next),
  );
  return {
    source: format(autoLayout(merged.doc)),
    diff: { components: merged.components, planes: merged.planes, connections: merged.connections },
  };
}

/** What a pull request does to a document's architecture. */
export type Walkthrough =
  /** It changes it: how, and the diagram, light and dark. */
  | { kind: "changes"; diff: DocDiff; images: { light: string; dark: string } }
  /** It changes nothing (any more). */
  | { kind: "none" }
  /** The file at its head isn't a document Archer can read. */
  | { kind: "problem"; message: string };

export interface WalkthroughContext {
  documentId: string;
  /** The document's title in Archer. */
  title: string;
  /** The document in Archer (`/documents/<id>`). */
  documentUrl: string;
  /** Whether the document in Archer has this component or plane, so a link can open it. */
  has: (path: string) => boolean;
  /** The commit described (the pull request's head). */
  head: string;
}

/** Text for markdown: no emphasis, links (written or autolinked), HTML or @mentions from a title or a message. */
const mdText = (s: string): string =>
  s
    .replace(/[\\`*_[\]<>|~!#]/g, "\\$&")
    .replace(/@/g, "@\u200b")
    .replace(/:\/\//g, ":\u200b//")
    .replace(/\bwww\./gi, "www\u200b.");
/** A code span that holds `s` whatever backticks it has. */
const code = (s: string): string => {
  const run = Math.max(0, ...[...s.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(run + 1);
  return run > 0 ? `${fence} ${s} ${fence}` : `${fence}${s}${fence}`;
};
const attr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const capitalized = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const words = (list: string[]): string =>
  list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
const connectionText = (c: ConnectionNode): string =>
  `${c.source.join(".")} ${c.arrow} ${c.target.join(".")}${c.type !== undefined ? ` @${c.type}` : ""}${c.label !== undefined ? ` : ${JSON.stringify(c.label)}` : ""}`;
const VERB: Record<ChangeKind, string> = { added: "Added", changed: "Changed", removed: "Removed" };
const ORDER: Record<ChangeKind, number> = { added: 0, changed: 1, removed: 2 };
const byKind = <T extends { kind: ChangeKind }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
const VIEW_NOUN = { sequence: "sequence", flow: "flow", states: "state machine", entities: "data model" } as const;
/** Most changes listed: a comment has a size limit, and a long list says little. */
const MAX_LINES = 50;

/**
 * The walkthrough comment on a pull request for one document: its title,
 * the change in one line, the diagram (light and dark, picked by the
 * reader's GitHub theme), what changed, and a link to the document.
 * Everything taken from the file is escaped or in a code span, since anyone
 * can open a pull request.
 */
export function walkthroughComment(ctx: WalkthroughContext, w: Walkthrough): string {
  const head = [walkthroughMarker(ctx.documentId), `### ${mdText(ctx.title)}`];
  const open = `[Open in Archer](${ctx.documentUrl})`;
  if (w.kind === "none") return [...head, "This pull request no longer changes the architecture.", "", open].join("\n");
  if (w.kind === "problem") return [...head, mdText(w.message), "", open].join("\n");

  const s = summarizeDiff(w.diff);
  const item = (path: string) =>
    ctx.has(path) ? `[${code(path)}](${ctx.documentUrl}${componentLink(path.split("."))})` : code(path);
  const fields = (f: string[] | undefined) => (f?.length ? `: ${words(f.map((x) => FIELD_WORDS[x] ?? x))}` : "");
  const lines = [
    ...(w.diff.title ? [`- Renamed to ${mdText(w.diff.title.to)}`] : []),
    ...byKind(w.diff.components).map((c) => `- ${VERB[c.kind]} ${item(c.path)}${fields(c.fields)}`),
    ...byKind(w.diff.planes).map((p) => `- ${VERB[p.kind]} plane ${item(p.path)}${fields(p.fields)}`),
    ...byKind(w.diff.connections).map(
      (c) => `- ${VERB[c.kind]} connection ${code(connectionText(c.connection))}${c.kind === "changed" ? ": payloads" : ""}`,
    ),
    ...byKind(w.diff.views).map((v) => `- ${VERB[v.kind]} ${VIEW_NOUN[v.view]} ${code(v.id)}`),
  ];
  const listed =
    lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), `- …and ${lines.length - MAX_LINES + 1} more`] : lines;
  return [
    ...head,
    `${changeCount(s) > 0 ? capitalized(describeChanges(s)) : "Renamed"}, as of ${code(ctx.head.slice(0, 7))}.`,
    "",
    "<picture>",
    `  <source media="(prefers-color-scheme: dark)" srcset="${attr(w.images.dark)}">`,
    `  <source media="(prefers-color-scheme: light)" srcset="${attr(w.images.light)}">`,
    `  <img alt="The architecture with this pull request's changes marked" src="${attr(w.images.light)}">`,
    "</picture>",
    "",
    ...listed,
    "",
    open,
  ].join("\n");
}
