import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import type { CodeGraph, CodeImport } from "@archer/lang";

// The code half of `archer check --code`: the files under a repository root
// and the imports between them, read from disk. JS/TS only: a small scanner
// finds the specifiers, and a resolver follows relative paths, workspace
// packages and tsconfig `paths` to files under the root. Everything else
// (npm packages, node builtins) is dropped.

const CODE = [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"];
const RESOLVE = [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs", ".json"];
/** What a TS import written with a JS extension may mean. */
const TS_FOR_JS: Record<string, string[]> = {
  ".js": [".ts", ".tsx", ".d.ts"],
  ".jsx": [".tsx"],
  ".mjs": [".mts", ".d.mts"],
  ".cjs": [".cts", ".d.cts"],
};
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", ".next", ".turbo", ".vercel", "coverage"]);

/** The nearest folder from `dir` up that holds `.git`, else `dir` itself. */
export function findRoot(dir: string): string {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return d;
    if (dirname(d) === d) return dir;
  }
}

export function codeGraph(root: string): CodeGraph {
  const files = listFiles(root);
  const read = (file: string): string | undefined => {
    try {
      return readFileSync(join(root, file), "utf8");
    } catch {
      return undefined;
    }
  };
  const resolve = resolver(files, read);
  const imports: CodeImport[] = [];
  for (const from of files) {
    if (!CODE.some((ext) => from.endsWith(ext))) continue;
    const text = read(from);
    if (text === undefined) continue;
    const seen = new Set<string>();
    for (const spec of importSpecifiers(text)) {
      const to = resolve(from, spec);
      if (to === undefined || to === from || seen.has(to)) continue;
      seen.add(to);
      imports.push({ from, to });
    }
  }
  return { files, imports };
}

/**
 * Every file under the root: what git tracks or would (`--exclude-standard`
 * leaves out what's ignored), else a walk that skips dependency and build
 * folders.
 */
function listFiles(root: string): string[] {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 256 * 1024 * 1024,
    });
    // A file deleted but not yet committed is still in the index.
    return [...new Set(out.split("\0"))].filter((f) => f !== "" && existsSync(join(root, f))).sort();
  } catch {
    return walk(root, "").sort();
  }
}

function walk(root: string, dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir === "" ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : walk(root, path);
    return entry.isFile() ? [path] : [];
  });
}

// ---------------------------------------------------------------------------
// The scanner

type Token = { kind: "word" | "punct" | "string" | "other"; value: string };

/** Words after which a `/` starts a regular expression, not a division. */
const BEFORE_EXPRESSION = new Set([
  "return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await",
]);
const WORD = /[\w$\u0080-￿]/;

/**
 * The module specifiers a JS/TS file names: `import … from "x"`, `export … from
 * "x"`, `import "x"`, `require("x")` and `import("x")`, in order. Comments,
 * strings, template literals and regular expressions are skipped, so text
 * that only looks like an import is not one. A string or regular expression
 * left open at the end of a line ends there.
 */
export function importSpecifiers(source: string): string[] {
  const tokens = tokenize(source);
  const specs: string[] = [];
  const isPunct = (t: Token | undefined, v: string) => t?.kind === "punct" && t.value === v;
  // `import x, { y as z } from "m"`, `export * as ns from "m"`: the clause, then `from`.
  const clause = (j: number) => {
    for (; j < tokens.length; j++) {
      const t = tokens[j]!;
      if (t.kind === "word" && t.value === "from" && tokens[j + 1]?.kind === "string") {
        specs.push(tokens[j + 1]!.value);
        return;
      }
      if (t.kind !== "word" && !(t.kind === "punct" && "{},*".includes(t.value))) return;
    }
  };
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    if (t.kind !== "word" || isPunct(tokens[k - 1], ".")) continue;
    if (t.value === "require" || t.value === "import") {
      const [open, arg, close] = [tokens[k + 1], tokens[k + 2], tokens[k + 3]];
      if (isPunct(open, "(") && arg?.kind === "string" && (isPunct(close, ")") || isPunct(close, ","))) {
        specs.push(arg.value);
        continue;
      }
    }
    if (t.value === "import") {
      const next = tokens[k + 1];
      if (next?.kind === "string") specs.push(next.value);
      else clause(k + 1);
    } else if (t.value === "export") {
      const next = tokens[k + 1];
      if (isPunct(next, "*") || isPunct(next, "{") || (next?.kind === "word" && next.value === "type")) clause(k + 1);
    }
  }
  return specs;
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const n = source.length;
  // The brace depth at which each `${` inside a template literal opened.
  const templates: number[] = [];
  let braces = 0;
  let i = source.startsWith("#!") ? source.indexOf("\n") : 0;
  if (i === -1) return tokens;

  const regexAllowed = () => {
    const t = tokens[tokens.length - 1];
    if (!t) return true;
    if (t.kind === "word") return BEFORE_EXPRESSION.has(t.value);
    if (t.kind === "punct") return !")]}".includes(t.value);
    return false;
  };
  /** The rest of a template literal from `i`: up to its closing backtick or the next `${`. */
  const template = () => {
    for (; i < n; i++) {
      const c = source[i];
      if (c === "\\") i++;
      else if (c === "`") {
        i++;
        tokens.push({ kind: "other", value: "`" });
        return;
      } else if (c === "$" && source[i + 1] === "{") {
        i += 2;
        templates.push(braces++);
        return;
      }
    }
  };

  while (i < n) {
    const c = source[i]!;
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
    } else if (c === "/" && source[i + 1] === "/") {
      i = source.indexOf("\n", i);
      if (i === -1) i = n;
    } else if (c === "/" && source[i + 1] === "*") {
      i = source.indexOf("*/", i + 2);
      i = i === -1 ? n : i + 2;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      let value = "";
      for (; j < n && source[j] !== c && source[j] !== "\n"; j++) {
        if (source[j] === "\\") j++;
        else value += source[j]!;
      }
      if (source[j] === c) tokens.push({ kind: "string", value });
      i = j + 1;
    } else if (c === "`") {
      i++;
      template();
    } else if (c === "/" && regexAllowed() && regexEnd(source, i) !== -1) {
      i = regexEnd(source, i);
      while (i < n && WORD.test(source[i]!)) i++;
      tokens.push({ kind: "other", value: "/" });
    } else if (WORD.test(c)) {
      let j = i + 1;
      while (j < n && WORD.test(source[j]!)) j++;
      tokens.push({ kind: "word", value: source.slice(i, j) });
      i = j;
    } else {
      i++;
      if (c === "{") braces++;
      else if (c === "}") {
        if (templates.length > 0 && templates[templates.length - 1] === braces - 1) {
          templates.pop();
          braces--;
          template();
          continue;
        }
        braces--;
      }
      tokens.push({ kind: "punct", value: c });
    }
  }
  return tokens;
}

/** Just past the regular expression starting at `i` (a `/`), or -1 when none closes on this line. */
function regexEnd(source: string, i: number): number {
  let inClass = false;
  for (let j = i + 1; j < source.length; j++) {
    const c = source[j];
    if (c === "\n") return -1;
    if (c === "\\") j++;
    else if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (c === "/" && !inClass) return j + 1;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// The resolver

type Resolve = (from: string, spec: string) => string | undefined;

interface Package {
  dir: string;
  manifest: { exports?: unknown; main?: unknown; types?: unknown; typings?: unknown; module?: unknown };
}

/** What a tsconfig.json says about bare specifiers (none of it, for most). */
interface PathsConfig {
  /** Where `paths` targets are relative to: `baseUrl`, else the config that holds `paths`. */
  base: string;
  paths: Record<string, string[]>;
  baseUrl?: string;
}

/**
 * Resolve specifiers to files in `files`: relative paths (with extension and
 * `index` lookup, and `.js` meaning `.ts`), `tsconfig.json` `paths` and
 * `baseUrl` (the nearest config above the importing file), then workspace
 * packages by name (any `package.json` with a `name`), through `exports`,
 * `types`/`main` or the subpath, mapped from `dist/` back to `src/`.
 */
export function resolver(files: readonly string[], read: (file: string) => string | undefined): Resolve {
  const set = new Set(files);

  const file = (base: string): string | undefined => {
    if (base.startsWith("../") || base === "..") return undefined;
    if (set.has(base)) return base;
    const ext = posix.extname(base);
    for (const ts of TS_FOR_JS[ext] ?? []) if (set.has(base.slice(0, -ext.length) + ts)) return base.slice(0, -ext.length) + ts;
    if (base !== "") for (const e of RESOLVE) if (set.has(base + e)) return base + e;
    const index = base === "" ? "index" : `${base}/index`;
    for (const e of RESOLVE) if (set.has(index + e)) return index + e;
    return undefined;
  };
  const at = (dir: string, rel: string) => posix.normalize(posix.join(dir, rel)).replace(/^\.\/?$/, "");

  const packages = new Map<string, Package>();
  const manifests = files.filter((f) => f === "package.json" || f.endsWith("/package.json"));
  for (const m of manifests.sort((a, b) => a.split("/").length - b.split("/").length)) {
    const manifest = parseJson(read(m));
    if (typeof manifest?.name === "string" && !packages.has(manifest.name))
      packages.set(manifest.name, { dir: posix.dirname(m) === "." ? "" : posix.dirname(m), manifest });
  }

  const configs = new Map<string, PathsConfig | undefined>();
  /** The `paths` and `baseUrl` that apply in `dir`: its nearest tsconfig.json. */
  const configFor = (dir: string): PathsConfig | undefined => {
    if (configs.has(dir)) return configs.get(dir);
    const path = at(dir, "tsconfig.json");
    const found = set.has(path)
      ? loadConfig(path, 0)
      : dir === ""
        ? undefined
        : configFor(posix.dirname(dir) === "." ? "" : posix.dirname(dir));
    configs.set(dir, found);
    return found;
  };
  const loadConfig = (path: string, depth: number): PathsConfig => {
    const json = parseJson(read(path), true);
    const dir = posix.dirname(path) === "." ? "" : posix.dirname(path);
    const options = (json?.compilerOptions ?? {}) as { paths?: Record<string, string[]>; baseUrl?: string };
    const parents = ([] as unknown[]).concat(json?.extends ?? []).filter((e): e is string => typeof e === "string" && e.startsWith("."));
    let inherited: PathsConfig | undefined;
    for (const e of parents) {
      if (depth > 8) break;
      const target = at(dir, e.endsWith(".json") ? e : `${e}.json`);
      if (set.has(target)) inherited = loadConfig(target, depth + 1);
    }
    const baseUrl = typeof options.baseUrl === "string" ? at(dir, options.baseUrl) : inherited?.baseUrl;
    const paths = options.paths ?? inherited?.paths;
    const base = baseUrl ?? (options.paths ? dir : inherited?.base ?? dir);
    return { base, paths: paths ?? {}, ...(baseUrl !== undefined ? { baseUrl } : {}) };
  };

  const viaPaths = (config: PathsConfig, spec: string): string | undefined => {
    let best: { prefix: string; star: string; targets: string[] } | undefined;
    for (const [pattern, targets] of Object.entries(config.paths)) {
      const star = pattern.indexOf("*");
      const prefix = star === -1 ? pattern : pattern.slice(0, star);
      const suffix = star === -1 ? "" : pattern.slice(star + 1);
      const fits = star === -1 ? spec === pattern : spec.startsWith(prefix) && spec.endsWith(suffix) && spec.length >= prefix.length + suffix.length;
      if (!fits || (best && best.prefix.length >= prefix.length)) continue;
      best = { prefix, star: star === -1 ? "" : spec.slice(prefix.length, spec.length - suffix.length), targets };
    }
    for (const target of best?.targets ?? []) {
      const found = file(at(config.base, target.replace("*", best!.star)));
      if (found) return found;
    }
    return undefined;
  };

  const viaPackage = (spec: string): string | undefined => {
    const parts = spec.split("/");
    const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
    const pkg = packages.get(name);
    if (!pkg) return undefined;
    const sub = spec.slice(name.length).replace(/^\//, "");
    const { exports, types, typings, main, module } = pkg.manifest;
    const targets =
      exports !== undefined
        ? exportTargets(exports, sub === "" ? "." : `./${sub}`)
        : sub !== ""
          ? [sub]
          : [types, typings, module, main].filter((t): t is string => typeof t === "string").concat("index");
    for (const t of targets) {
      const path = at(pkg.dir, t);
      const found = file(path) ?? file(fromDist(path, pkg.dir));
      if (found) return found;
    }
    return undefined;
  };

  return (from, spec) => {
    if (spec.startsWith("./") || spec.startsWith("../") || spec === "." || spec === "..") {
      const dir = posix.dirname(from);
      return file(at(dir === "." ? "" : dir, spec));
    }
    if (spec.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(spec)) return undefined;
    const dir = posix.dirname(from);
    const config = configFor(dir === "." ? "" : dir);
    if (config) {
      const found = viaPaths(config, spec) ?? (config.baseUrl !== undefined ? file(at(config.baseUrl, spec)) : undefined);
      if (found) return found;
    }
    return viaPackage(spec);
  };
}

/** A built file's source: `dist/x.js` or `dist/x.d.ts` → `src/x`, which file() then completes. */
const fromDist = (path: string, dir: string): string => {
  const rel = dir === "" ? path : path.slice(dir.length + 1);
  if (!rel.startsWith("dist/")) return path;
  const src = `src/${rel.slice("dist/".length)}`.replace(/(\.d)?\.[cm]?[jt]sx?$/, "");
  return dir === "" ? src : `${dir}/${src}`;
};

/** The targets `exports` gives for a subpath (`.` or `./x`), every condition's in the order written. */
function exportTargets(exports: unknown, sub: string): string[] {
  const flat = (v: unknown): string[] =>
    typeof v === "string"
      ? [v]
      : Array.isArray(v)
        ? v.flatMap(flat)
        : v !== null && typeof v === "object"
          ? Object.values(v).flatMap(flat)
          : [];
  if (typeof exports === "string" || Array.isArray(exports)) return sub === "." ? flat(exports) : [];
  if (exports === null || typeof exports !== "object") return [];
  const map = exports as Record<string, unknown>;
  if (!Object.keys(map).some((k) => k.startsWith("."))) return sub === "." ? flat(map) : [];
  if (sub in map) return flat(map[sub]);
  // Patterns: "./*": "./src/*.ts", the longest prefix first.
  const pattern = Object.keys(map)
    .filter((k) => k.includes("*"))
    .map((k) => ({ k, prefix: k.slice(0, k.indexOf("*")), suffix: k.slice(k.indexOf("*") + 1) }))
    .filter(({ prefix, suffix }) => sub.startsWith(prefix) && sub.endsWith(suffix) && sub.length >= prefix.length + suffix.length)
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!pattern) return [];
  const star = sub.slice(pattern.prefix.length, sub.length - pattern.suffix.length);
  return flat(map[pattern.k]).map((t) => t.replaceAll("*", star));
}

/** JSON, or a tsconfig's JSON with comments and trailing commas; undefined when it isn't. */
function parseJson(text: string | undefined, commented = false): Record<string, unknown> | undefined {
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(commented ? stripComments(text) : text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function stripComments(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') {
      let j = i + 1;
      for (; j < text.length && text[j] !== '"'; j++) if (text[j] === "\\") j++;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

