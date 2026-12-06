import { findComponent, isUnderPath } from "./scope";
import type { ArchDoc, ComponentNode, ConnectionNode, Diagnostic } from "./types";

/**
 * Drift between a document and the code its `src` paths name (`archer check
 * --code`). Pure: the caller reads the code into a CodeGraph.
 *
 * Each file belongs to the component with the longest `src` covering it (a
 * folder covers everything under it; a tie goes to the deeper component), so
 * a parent with `src "apps/web"` owns what its parts don't claim. An import
 * between two components' code needs a connection between them: one end on
 * the importer's lineage (itself, an ancestor, or a part nested in it), the
 * other on the imported one's, either way round, any arrow.
 */

/** The code under a repository root. Paths are repo-relative and POSIX (`apps/web/lib/svg.ts`). */
export interface CodeGraph {
  /** Every file under the root, code or not: `src` paths are checked against these. */
  files: readonly string[];
  /** File-to-file imports, already resolved. */
  imports: readonly CodeImport[];
}

export interface CodeImport {
  from: string;
  to: string;
}

export interface DriftDiagnostic extends Diagnostic {
  /** W309: a `src` path that doesn't exist. W310: an import no connection carries. */
  code: "W309" | "W310";
  /** The component it is about: the one naming the path (W309), the one whose code imports (W310). */
  component: string[];
  /** Where in the code: the missing path (W309), the first importing file (W310). */
  codePath: string;
}

export interface DriftResult {
  diagnostics: DriftDiagnostic[];
  /**
   * Connections whose two ends both own code, where neither side's code
   * imports the other's. Calls over the network look like this too, so these
   * are advice, not diagnostics.
   */
  unbacked: ConnectionNode[];
}

const EXAMPLES = 3;

/** A URL rather than a repo path: `https://…`, `mailto:…`. */
const isUrl = (src: string): boolean => /^[a-z][a-z0-9+.-]*:/i.test(src);

/** A repo path as the code graph spells it: no `/` or `./` in front, no empty or `.` segment, no `/` behind; "" is the whole repository. */
const normalize = (src: string): string =>
  src
    .trim()
    .split("/")
    .filter((s) => s !== "" && s !== ".")
    .join("/");

const covers = (prefix: string, file: string): boolean =>
  prefix === "" || file === prefix || file.startsWith(prefix + "/");

/** One end on each side, lineage counted: a path, its ancestors and what is nested in it. */
const related = (a: string, b: string): boolean => isUnderPath(a, b) || isUnderPath(b, a);

export function checkDrift(doc: ArchDoc, graph: CodeGraph): DriftResult {
  // Every component's paths, in the order they are written (planes are
  // transparent: they hold no components of their own).
  const claims: { prefix: string; owner: string; src: string }[] = [];
  const order = new Map<string, number>();
  const walk = (components: readonly ComponentNode[], path: readonly string[]) => {
    for (const c of components) {
      const key = [...path, c.id].join(".");
      order.set(key, order.size);
      for (const src of c.src ?? []) if (!isUrl(src)) claims.push({ prefix: normalize(src), owner: key, src });
      walk(c.children, [...path, c.id]);
    }
  };
  walk(doc.components, []);

  const existing = new Set<string>(graph.files);
  for (const f of graph.files) for (let i = f.indexOf("/"); i !== -1; i = f.indexOf("/", i + 1)) existing.add(f.slice(0, i));

  const diagnostics: DriftDiagnostic[] = [];
  const diagnostic = (code: DriftDiagnostic["code"], owner: string, codePath: string, message: string): DriftDiagnostic => {
    const component = owner.split(".");
    const span = findComponent(doc, component)?.span;
    return { code, severity: "warning", message, component, codePath, ...(span ? { span } : {}) };
  };

  for (const c of claims) {
    if (c.prefix === "" ? graph.files.length > 0 : existing.has(c.prefix)) continue;
    diagnostics.push(diagnostic("W309", c.owner, c.src, `${c.owner} names src "${c.src}", but there is no such file or folder in the code`));
  }

  // Longest prefix first; on a tie, the deeper component.
  const ranked = [...claims].sort(
    (a, b) => b.prefix.length - a.prefix.length || b.owner.split(".").length - a.owner.split(".").length,
  );
  const owners = new Map<string, string | undefined>();
  const ownerOf = (file: string): string | undefined => {
    if (!owners.has(file)) owners.set(file, ranked.find((c) => covers(c.prefix, file))?.owner);
    return owners.get(file);
  };

  // Imports between components, grouped by the pair (importer first).
  const pairs = new Map<string, { from: string; to: string; imports: CodeImport[] }>();
  for (const imp of graph.imports) {
    const from = ownerOf(imp.from);
    const to = ownerOf(imp.to);
    if (from === undefined || to === undefined || related(from, to)) continue;
    const key = `${from} ${to}`;
    const pair = pairs.get(key);
    if (pair) pair.imports.push(imp);
    else pairs.set(key, { from, to, imports: [imp] });
  }

  const joined = (x: string, y: string): boolean =>
    doc.connections.some((c) => {
      const s = c.source.join(".");
      const t = c.target.join(".");
      return (related(x, s) && related(y, t)) || (related(x, t) && related(y, s));
    });

  const undeclared = [...pairs.values()]
    .filter((p) => !joined(p.from, p.to))
    .sort((a, b) => order.get(a.to)! - order.get(b.to)!);
  for (const p of undeclared) {
    const imports = [...p.imports].sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
    const shown = imports.slice(0, EXAMPLES).map((i) => `${i.from} → ${i.to}`);
    if (imports.length > EXAMPLES) shown.push(`and ${imports.length - EXAMPLES} more`);
    diagnostics.push(
      diagnostic("W310", p.from, imports[0]!.from, `${p.from} imports ${p.to} in code (${shown.join(", ")}), but no connection joins them`),
    );
  }

  // A connection is backed when code inside one end imports code inside the other.
  const owning = [...new Set(graph.files.map(ownerOf))].filter((o): o is string => o !== undefined);
  const ownsCode = (p: string) => owning.some((o) => isUnderPath(o, p));
  const imports = (x: string, y: string) =>
    [...pairs.values()].some(
      (p) => (isUnderPath(p.from, x) && isUnderPath(p.to, y)) || (isUnderPath(p.from, y) && isUnderPath(p.to, x)),
    );
  const unbacked: ConnectionNode[] = [];
  const seen = new Set<string>();
  for (const c of doc.connections) {
    const s = c.source.join(".");
    const t = c.target.join(".");
    const key = s < t ? `${s} ${t}` : `${t} ${s}`;
    if (seen.has(key) || related(s, t)) continue;
    seen.add(key);
    if (ownsCode(s) && ownsCode(t) && !imports(s, t)) unbacked.push(c);
  }

  // Component by component, as written; W309 before W310 on each.
  diagnostics.sort((a, b) => order.get(a.component.join("."))! - order.get(b.component.join("."))!);
  return { diagnostics, unbacked };
}
