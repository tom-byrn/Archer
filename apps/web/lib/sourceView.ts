/**
 * Pure helpers for the code viewer (`components/SourceViewer.tsx`): which
 * `src` entries it can open, and how a path reads in its breadcrumb.
 */

/**
 * A `src` entry as a repo path the viewer can read ("apps/api/src/" →
 * "apps/api/src"), or null for a URL or anything that leaves the repo.
 */
export function repoSourcePath(src: string): string | null {
  const s = src.trim();
  // A URL (or any scheme: mailto:, file:…) opens as a link instead.
  if (s === "" || /^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  const parts = s.split(/[\\/]+/).filter((p) => p !== "" && p !== ".");
  if (parts.includes("..")) return null;
  return parts.join("/");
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
