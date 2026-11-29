/**
 * `src` entries (spec §3.2): a repo path, a URL, or a repo path to a file
 * with one declaration in it named after `#` (`invoices.ts#createInvoice`,
 * `service.ts#InvoiceService.refund`). Pure: what an entry says, and which
 * files Archer can find symbols in. Finding one is `symbols.ts`.
 */

/** A language Archer finds symbols in, and the file extensions it covers. */
export interface SymbolLanguage {
  id: SymbolLanguageId;
  name: string;
  extensions: readonly string[];
}

export type SymbolLanguageId = "typescript" | "tsx" | "javascript" | "jsx" | "python" | "rust" | "go" | "java";

/** Every language a `#Symbol` can point into, in the order the docs list them. */
export const SYMBOL_LANGUAGES: readonly SymbolLanguage[] = [
  { id: "typescript", name: "TypeScript", extensions: ["ts", "mts", "cts"] },
  { id: "tsx", name: "TSX", extensions: ["tsx"] },
  { id: "javascript", name: "JavaScript", extensions: ["js", "mjs", "cjs"] },
  { id: "jsx", name: "JSX", extensions: ["jsx"] },
  { id: "python", name: "Python", extensions: ["py", "pyi"] },
  { id: "rust", name: "Rust", extensions: ["rs"] },
  { id: "go", name: "Go", extensions: ["go"] },
  { id: "java", name: "Java", extensions: ["java"] },
];

/** "TypeScript, JavaScript, Python, Rust, Go and Java" — for messages. */
export const SYMBOL_LANGUAGE_NAMES = "TypeScript, JavaScript, Python, Rust, Go and Java";

/** The language a file path's symbols are read in, or null when Archer can't read them. */
export function symbolLanguage(path: string): SymbolLanguage | null {
  const file = path.slice(path.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = file.slice(dot + 1).toLowerCase();
  return SYMBOL_LANGUAGES.find((l) => l.extensions.includes(ext)) ?? null;
}

/** One segment of a symbol: an identifier as these languages write one. */
const SEGMENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** `createInvoice`, `InvoiceService.refund`: identifiers joined by dots. */
export const isSymbolName = (s: string): boolean => s.split(".").every((seg) => SEGMENT.test(seg));

/** What one `src` entry points at. */
export type SourceRef =
  | { kind: "url"; url: string }
  /** `symbol` is what follows `#`, as written ("" for a bare `#`). */
  | { kind: "repo"; path: string; symbol?: string };

const isUrl = (s: string) => /^[a-z][a-z0-9+.-]*:/i.test(s);

/**
 * A `src` entry, read: a URL (any scheme) as it is; otherwise a repo path,
 * split at its first `#` into the path and the symbol after it. Paths are
 * as written (see `normalizeRepoPath` for the canonical form).
 */
export function parseSource(src: string): SourceRef {
  const s = src.trim();
  if (isUrl(s)) return { kind: "url", url: s };
  const hash = s.indexOf("#");
  if (hash < 0) return { kind: "repo", path: s };
  return { kind: "repo", path: s.slice(0, hash), symbol: s.slice(hash + 1).trim() };
}

/**
 * A repo path in canonical form ("./apps//api/" → "apps/api"), or null when
 * it leaves the repository (`..`).
 */
export function normalizeRepoPath(path: string): string | null {
  const parts = path.split(/[\\/]+/).filter((p) => p !== "" && p !== ".");
  if (parts.includes("..")) return null;
  return parts.join("/");
}

/** `path#Symbol` — the entry that names `symbol` in `path` (no symbol: the path). */
export const sourceWithSymbol = (path: string, symbol?: string | null): string =>
  symbol ? `${path}#${symbol}` : path;

/**
 * What's wrong with an entry's symbol, as a sentence for W309, or null when
 * it has none or Archer can look it up: the symbol is a name (`a.b.c`) in a
 * file of a language Archer reads.
 */
export function symbolProblem(src: string): string | null {
  const ref = parseSource(src);
  if (ref.kind !== "repo" || ref.symbol === undefined) return null;
  const whole = `or drop the '#…' to point at the whole file`;
  if (ref.symbol === "") return `nothing follows '#'. Name a function, class or other declaration in the file, ${whole}.`;
  if (!isSymbolName(ref.symbol))
    return `'${ref.symbol}' isn't a symbol name. Write a declaration's name, with '.' between a type and its member (InvoiceService.refund), ${whole}.`;
  const path = ref.path.trim().replace(/[\\/]+$/, "");
  if (path === "") return `a symbol needs the file it's in, written before '#'.`;
  if (symbolLanguage(path)) return null;
  const file = path.slice(path.lastIndexOf("/") + 1);
  const dot = file.lastIndexOf(".");
  if (dot <= 0) return `a symbol needs a file, and '${path}' has no extension (a folder?). Name the file it's in, ${whole}.`;
  return `Archer can't find symbols in .${file.slice(dot + 1)} files, only in ${SYMBOL_LANGUAGE_NAMES} files. Drop the '#…' to point at the whole file.`;
}
