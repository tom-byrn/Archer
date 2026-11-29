/**
 * Pure helpers for the code viewer (`components/SourceViewer.tsx`): which
 * `src` entries it can open, and how a path reads in its breadcrumb.
 */

import { normalizeRepoPath, parseSource } from "@archer/lang";

/** A `src` entry the viewer opens: a repo path, and the symbol it names in it (`#…`). */
export interface RepoSource {
  path: string;
  symbol?: string;
}

/**
 * A `src` entry as a repo source the viewer can read
 * ("apps/api/src/" → "apps/api/src", "a.ts#run" → a.ts and `run`), or null
 * for a URL or anything that leaves the repo.
 */
export function repoSource(src: string): RepoSource | null {
  const ref = parseSource(src);
  // A URL (or any scheme: mailto:, file:…) opens as a link instead.
  if (ref.kind === "url" || ref.path.trim() === "") return null;
  const path = normalizeRepoPath(ref.path.trim());
  if (path === null) return null;
  return ref.symbol ? { path, symbol: ref.symbol } : { path };
}

/** Just the path of `repoSource` (its symbol dropped). */
export const repoSourcePath = (src: string): string | null => repoSource(src)?.path ?? null;

/**
 * Lines `first`–`last` (1-based, inclusive) of a text: what the viewer shows
 * of a file when it opens on one symbol.
 */
export function sliceLines(text: string, first: number, last: number): string {
  const lines = text.split("\n");
  return lines.slice(Math.max(0, first - 1), Math.max(first - 1, last)).join("\n");
}

/** The last segment of a path ("" for the repo root). */
export const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The folder a path sits in ("" at the root). */
export const parentPath = (path: string): string => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};

export interface Crumb {
  name: string;
  path: string;
  /** Inside the source the viewer was opened on (or the source itself). */
  inRoot: boolean;
}

/** Each segment of `path`, with whether it lies inside `root`. */
export function crumbs(path: string, root: string): Crumb[] {
  const parts = path.split("/").filter(Boolean);
  return parts.map((name, i) => {
    const p = parts.slice(0, i + 1).join("/");
    return { name, path: p, inRoot: root === "" || p === root || p.startsWith(`${root}/`) };
  });
}

/** "1.2 KB" — a file's size, for folder listings. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
