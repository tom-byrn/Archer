/**
 * Finding a `src` entry's symbol (`invoices.ts#createInvoice`, spec §3.2) in
 * the file's text. Works on a Lezer syntax tree the caller parses (the code
 * viewer reuses its highlighting grammar; the CLI parses with `@lezer/*`), so
 * this module stays free of parsers: it only knows, per language, which
 * nodes declare something and where their names are.
 *
 * A symbol is a top-level declaration (function, class, interface, type,
 * enum, variable, module…) or a member of one, dotted: `InvoiceService.refund`,
 * a Rust `impl Server { fn new }` as `Server.new`, a Go method
 * `func (s *Server) Handle` as `Server.Handle`. Function bodies are never
 * entered: what's declared inside a function isn't a symbol.
 */

import { forEachScope } from "./scope";
import { normalizeRepoPath, parseSource, symbolLanguage, symbolProblem, type SymbolLanguageId } from "./sources";
import type { ArchDoc, Diagnostic } from "./types";

/** What `symbols.ts` needs of a Lezer `SyntaxNode` (Lezer's own fits). */
export interface SyntaxNodeLike {
  readonly name: string;
  readonly from: number;
  readonly to: number;
  readonly parent: SyntaxNodeLike | null;
  readonly firstChild: SyntaxNodeLike | null;
  readonly nextSibling: SyntaxNodeLike | null;
  readonly prevSibling: SyntaxNodeLike | null;
}

/** What `symbols.ts` needs of a Lezer `Tree`. */
export interface TreeLike {
  readonly topNode: SyntaxNodeLike;
}

export type SymbolKind =
  | "function"
  | "method"
  | "class"
  | "interface"
  | "struct"
  | "trait"
  | "enum"
  | "type"
  | "module"
  | "variable"
  | "constant"
  | "property"
  | "macro";

/** One declaration in a file. */
export interface SourceSymbol {
  /** Qualified name: `createInvoice`, `InvoiceService.refund`. */
  name: string;
  kind: SymbolKind;
  /** Offsets of the whole declaration, with its doc comment, decorators and `export`. */
  from: number;
  to: number;
  /** 1-based lines of `from` and of the declaration's last character. */
  line: number;
  endLine: number;
}

/* ------------------------------------------------------------- Languages */

interface Rule {
  kind: SymbolKind;
  /** The names this node declares (several for `let a = 1, b = 2`). */
  names: (n: SyntaxNodeLike, text: string) => string[];
  /** Members are looked for inside it (a class body, a module). */
  container?: boolean;
  /** A prefix for its names that isn't a symbol itself (a Go method's receiver). */
  scope?: (n: SyntaxNodeLike, text: string) => string | null;
}

interface Grammar {
  rules: Record<string, Rule>;
  /** Scopes that aren't symbols (a Rust `impl`): their name prefixes what's inside. */
  scopes?: Record<string, (n: SyntaxNodeLike, text: string) => string | null>;
  /** Parents that belong to a declaration's range (`export`, decorators, attributes). */
  wrappers: ReadonlySet<string>;
  comments: ReadonlySet<string>;
}

const children = (n: SyntaxNodeLike): SyntaxNodeLike[] => {
  const out: SyntaxNodeLike[] = [];
  for (let c = n.firstChild; c; c = c.nextSibling) out.push(c);
  return out;
};
const textOf = (n: SyntaxNodeLike, text: string) => text.slice(n.from, n.to);

/** The text of each direct child named one of `names`. */
const named =
  (...names: string[]) =>
  (n: SyntaxNodeLike, text: string): string[] =>
    children(n)
      .filter((c) => names.includes(c.name))
      .map((c) => textOf(c, text));
/** Only the first such child. */
const firstNamed =
  (...names: string[]) =>
  (n: SyntaxNodeLike, text: string): string[] =>
    named(...names)(n, text).slice(0, 1);

const rule = (kind: SymbolKind, names: Rule["names"], extra: Partial<Rule> = {}): Rule => ({ kind, names, ...extra });

const javascript: Grammar = {
  rules: {
    FunctionDeclaration: rule("function", firstNamed("VariableDefinition")),
    ClassDeclaration: rule("class", firstNamed("VariableDefinition"), { container: true }),
    InterfaceDeclaration: rule("interface", firstNamed("TypeDefinition"), { container: true }),
    TypeAliasDeclaration: rule("type", firstNamed("TypeDefinition")),
    EnumDeclaration: rule("enum", firstNamed("TypeDefinition")),
    NamespaceDeclaration: rule("module", firstNamed("VariableDefinition"), { container: true }),
    VariableDeclaration: rule("variable", named("VariableDefinition")),
    MethodDeclaration: rule("method", firstNamed("PropertyDefinition")),
    PropertyDeclaration: rule("property", firstNamed("PropertyDefinition")),
    MethodType: rule("method", firstNamed("PropertyDefinition")),
    PropertyType: rule("property", firstNamed("PropertyDefinition")),
  },
  wrappers: new Set(["ExportDeclaration", "AmbientDeclaration"]),
  comments: new Set(["BlockComment", "LineComment"]),
};

/** `a = b = 1`, `a, b = f()`, `x: int = 5`: the names assigned to, not the values. */
function pythonAssigned(n: SyntaxNodeLike, text: string): string[] {
  const kids = children(n);
  let end = -1;
  kids.forEach((c, i) => {
    if (c.name === "AssignOp") end = i;
  });
  if (end < 0) end = kids.findIndex((c) => c.name === "TypeDef");
  if (end < 0) return [];
  return kids
    .slice(0, end)
    .filter((c) => c.name === "VariableName")
    .map((c) => textOf(c, text));
}

const python: Grammar = {
  rules: {
    FunctionDefinition: rule("function", firstNamed("VariableName")),
    ClassDefinition: rule("class", firstNamed("VariableName"), { container: true }),
    AssignStatement: rule("variable", pythonAssigned),
  },
  wrappers: new Set(["DecoratedStatement"]),
  comments: new Set(["Comment"]),
};

/** A Rust type's name: `Server`, `Wrapper<T>` → `Wrapper`, `a::B` → `B`, `&T` → `T`. */
function rustTypeName(n: SyntaxNodeLike, text: string): string | null {
  if (n.name === "TypeIdentifier") return textOf(n, text);
  const kids = children(n).filter((c) => /Type/.test(c.name));
  if (kids.length === 0) return null;
  const pick = n.name === "ScopedTypeIdentifier" ? kids[kids.length - 1]! : kids[0]!;
  return rustTypeName(pick, text);
}

/** `impl Server`, `impl<T> Wrapper<T>`, `impl Display for Server`: the type implemented on. */
function rustImplType(n: SyntaxNodeLike, text: string): string | null {
  const kids = children(n);
  const forAt = kids.findIndex((c) => c.name === "for");
  const types = kids.slice(forAt + 1).filter((c) => /Type/.test(c.name) && !/Param/.test(c.name));
  return types[0] ? rustTypeName(types[0], text) : null;
}

const rust: Grammar = {
  rules: {
    FunctionItem: rule("function", firstNamed("BoundIdentifier")),
    StructItem: rule("struct", firstNamed("TypeIdentifier")),
    UnionItem: rule("struct", firstNamed("TypeIdentifier")),
    EnumItem: rule("enum", firstNamed("TypeIdentifier")),
    TraitItem: rule("trait", firstNamed("TypeIdentifier"), { container: true }),
    ModItem: rule("module", firstNamed("BoundIdentifier"), { container: true }),
    ConstItem: rule("constant", firstNamed("BoundIdentifier")),
    StaticItem: rule("constant", firstNamed("BoundIdentifier")),
    TypeItem: rule("type", firstNamed("TypeIdentifier")),
    MacroDefinition: rule("macro", firstNamed("Identifier")),
  },
  scopes: { ImplItem: rustImplType },
  wrappers: new Set(["AttributeItem"]),
  comments: new Set(["LineComment", "BlockComment"]),
};

/** `func (s *Server) Handle()` → `Server`; `(w *Wrapper[T])` → `Wrapper`. */
function goReceiver(n: SyntaxNodeLike, text: string): string | null {
  const params = children(n).find((c) => c.name === "Parameters");
  const param = params && children(params).find((c) => c.name === "Parameter");
  if (!param) return null;
  const find = (x: SyntaxNodeLike): string | null => {
    if (x.name === "TypeName") return textOf(x, text);
    for (const c of children(x)) {
      if (c.name === "TypeArgs") continue;
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  };
  for (const c of children(param)) {
    if (c.name === "DefName") continue;
    const hit = find(c);
    if (hit) return hit;
  }
  return null;
}

const go: Grammar = {
  rules: {
    FunctionDecl: rule("function", firstNamed("DefName")),
    MethodDecl: rule("method", firstNamed("FieldName"), { scope: goReceiver }),
    TypeSpec: rule("type", firstNamed("DefName"), { container: true }),
    AliasSpec: rule("type", firstNamed("DefName")),
    FieldDecl: rule("property", named("FieldName")),
    MethodElem: rule("method", firstNamed("FieldName")),
    ConstSpec: rule("constant", named("DefName")),
    VarSpec: rule("variable", named("DefName")),
  },
  wrappers: new Set(["TypeDecl", "ConstDecl", "VarDecl"]),
  comments: new Set(["LineComment", "BlockComment"]),
};

/** `private int a, b;` → a, b. */
function javaFields(n: SyntaxNodeLike, text: string): string[] {
  return children(n)
    .filter((c) => c.name === "VariableDeclarator")
    .flatMap((c) => named("Definition")(c, text).slice(0, 1));
}

const java: Grammar = {
  rules: {
    ClassDeclaration: rule("class", firstNamed("Definition"), { container: true }),
    InterfaceDeclaration: rule("interface", firstNamed("Definition"), { container: true }),
    EnumDeclaration: rule("enum", firstNamed("Definition"), { container: true }),
    RecordDeclaration: rule("class", firstNamed("Definition"), { container: true }),
    AnnotationTypeDeclaration: rule("interface", firstNamed("Definition"), { container: true }),
    MethodDeclaration: rule("method", firstNamed("Definition")),
    ConstructorDeclaration: rule("method", firstNamed("Definition")),
    FieldDeclaration: rule("property", javaFields),
    ConstantDeclaration: rule("constant", javaFields),
    EnumConstant: rule("constant", firstNamed("Definition")),
  },
  wrappers: new Set(),
  comments: new Set(["LineComment", "BlockComment"]),
};

const GRAMMARS: Record<SymbolLanguageId, Grammar> = {
  typescript: javascript,
  tsx: javascript,
  javascript,
  jsx: javascript,
  python,
  rust,
  go,
  java,
};

/** Kinds whose functions are methods (not a module's or a namespace's). */
const TYPE_KINDS: ReadonlySet<SymbolKind | "impl"> = new Set(["class", "interface", "struct", "trait", "type", "enum", "impl"]);

/* ---------------------------------------------------------------- Lookup */

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}

function lineAt(starts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * The declaration's whole range: out through its wrappers (`export`,
 * decorators, attributes), back over the comments right above it (no blank
 * line between, each on its own line), trailing whitespace trimmed.
 */
function extent(node: SyntaxNodeLike, g: Grammar, text: string): { from: number; to: number } {
  let n = node;
  while (n.parent && g.wrappers.has(n.parent.name)) n = n.parent;
  let from = n.from;
  for (let prev = n.prevSibling; prev && g.comments.has(prev.name); prev = prev.prevSibling) {
    const gap = text.slice(prev.to, from);
    if (/\S/.test(gap) || (gap.match(/\n/g)?.length ?? 0) > 1) break;
    const lineStart = text.lastIndexOf("\n", prev.from - 1) + 1;
    if (/\S/.test(text.slice(lineStart, prev.from))) break;
    from = prev.from;
  }
  let to = n.to;
  while (to > from && /\s/.test(text[to - 1]!)) to--;
  return { from, to };
}

/** Every symbol in a file, in the order they're declared. */
export function listSymbols(tree: TreeLike, text: string, language: SymbolLanguageId): SourceSymbol[] {
  const g = GRAMMARS[language];
  const starts = lineStarts(text);
  const out: SourceSymbol[] = [];

  const walk = (node: SyntaxNodeLike, scope: readonly string[], scopeKind: SymbolKind | "impl" | null) => {
    for (let c = node.firstChild; c; c = c.nextSibling) {
      const r = g.rules[c.name];
      if (!r) {
        const scoped = g.scopes?.[c.name];
        if (scoped) {
          const name = scoped(c, text);
          walk(c, name ? [...scope, name] : scope, "impl");
        } else if (c.firstChild) walk(c, scope, scopeKind);
        continue;
      }
      const names = r.names(c, text).filter((s) => s !== "");
      const prefix = r.scope?.(c, text);
      const at = prefix ? [...scope, prefix] : scope;
      const kind: SymbolKind =
        r.kind === "function" && at.length > 0 && (prefix || (scopeKind && TYPE_KINDS.has(scopeKind))) ? "method" : r.kind;
      const { from, to } = extent(c, g, text);
      for (const name of names)
        out.push({ name: [...at, name].join("."), kind, from, to, line: lineAt(starts, from), endLine: lineAt(starts, Math.max(from, to - 1)) });
      if (r.container) walk(c, names[0] ? [...at, names[0]] : at, r.kind);
    }
  };
  walk(tree.topNode, [], null);
  return out;
}

export interface SymbolLookup {
  /** Every declaration of the symbol (overloads, a Go type and its methods aside), in order. */
  matches: SourceSymbol[];
  /** When there are none: symbols with a similar name (same last segment, any case). */
  suggestions: string[];
}

/** Where `symbol` is declared in the file. */
export function findSymbol(tree: TreeLike, text: string, language: SymbolLanguageId, symbol: string): SymbolLookup {
  return lookupSymbol(listSymbols(tree, text, language), symbol);
}

/** Edit distance between two short strings (insert, delete, substitute). */
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length]!;
}

/** `findSymbol` over symbols already listed. */
export function lookupSymbol(symbols: readonly SourceSymbol[], symbol: string): SymbolLookup {
  const matches = symbols.filter((s) => s.name === symbol);
  if (matches.length > 0) return { matches, suggestions: [] };
  // Close names: the same name in another case or under another type
  // (`refund` → `InvoiceService.refund`), else a near miss (`findSymbols`).
  const lower = symbol.toLowerCase();
  const last = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const want = last(symbol);
  const near = (s: SourceSymbol) => {
    const got = last(s.name);
    return Math.min(want.length, got.length) >= 4 && distance(want, got) <= (want.length >= 8 ? 2 : 1);
  };
  const same = symbols.filter((s) => s.name.toLowerCase() === lower || last(s.name) === want);
  const suggestions = [...new Set((same.length > 0 ? same : symbols.filter(near)).map((s) => s.name))].slice(0, 3);
  return { matches, suggestions };
}

/* ---------------------------------------------------------------- Checks */

export interface SymbolCheckOptions {
  /** A repo file's text (repo-relative path), or undefined when it isn't there. */
  read: (path: string) => string | undefined;
  /** Parse a file's text with the language's Lezer grammar. */
  parse: (language: SymbolLanguageId, text: string) => TreeLike;
}

/**
 * W310: every `src "file#Symbol"` names a declaration that is in the file.
 * Needs the code, so only where it's at hand (`archer check` reads the
 * repository on disk); entries with a W309 problem are left to `validate`.
 */
export function checkSourceSymbols(doc: ArchDoc, opts: SymbolCheckOptions): Diagnostic[] {
  const out: Diagnostic[] = [];
  const files = new Map<string, SourceSymbol[] | null>();
  const symbolsIn = (path: string, language: SymbolLanguageId): SourceSymbol[] | null => {
    if (!files.has(path)) {
      const text = opts.read(path);
      files.set(path, text === undefined ? null : listSymbols(opts.parse(language, text), text, language));
    }
    return files.get(path)!;
  };
  forEachScope(doc, (scopePath, scope) => {
    for (const c of scope.components) {
      const owner = [...scopePath, c.id].join(".");
      for (const src of c.src ?? []) {
        const ref = parseSource(src);
        if (ref.kind !== "repo" || !ref.symbol || symbolProblem(src)) continue;
        const path = normalizeRepoPath(ref.path);
        const language = path && symbolLanguage(path);
        if (!path || !language) continue;
        const symbols = symbolsIn(path, language.id);
        if (symbols === null) {
          out.push({
            code: "W310",
            severity: "warning",
            message: `src "${src}" on '${owner}': there's no file ${path} in the repository.`,
            span: c.span,
          });
          continue;
        }
        const { matches, suggestions } = lookupSymbol(symbols, ref.symbol);
        if (matches.length > 0) continue;
        const hint =
          suggestions.length > 0
            ? ` Did you mean ${suggestions.map((s) => `'${s}'`).join(" or ")}?`
            : symbols.length > 0
              ? ` It declares ${symbols
                  .filter((s) => !s.name.includes("."))
                  .slice(0, 6)
                  .map((s) => `'${s.name}'`)
                  .join(", ")}${symbols.filter((s) => !s.name.includes(".")).length > 6 ? ", …" : ""}.`
              : "";
        out.push({
          code: "W310",
          severity: "warning",
          message: `src "${src}" on '${owner}': ${path} has no '${ref.symbol}'.${hint}`,
          span: c.span,
        });
      }
    }
  });
  return out;
}
