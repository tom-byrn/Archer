"use client";

/**
 * The code viewer: a component's source (one `src` entry) read from its
 * linked GitHub repository, in the code popout. A file opens highlighted
 * (`lib/sourceLanguage.ts` picks the grammar); a folder opens with a file
 * tree beside a listing, and every file under it opens the same way. Reads go
 * through `/api/github/source` with the viewer's own GitHub access, so it
 * shows what they could see on GitHub and nothing more.
 *
 * A source that names a symbol (`invoices.ts#createInvoice`) opens on just
 * that declaration, with its real line numbers; "Whole file" shows the rest
 * with it lit. Any file in a language Archer reads symbols in has an outline
 * to jump between them, and from the edit form one can be linked
 * (`onLink`), which makes the source `file#Symbol`.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { RangeSetBuilder, type Extension } from "@codemirror/state";
import type { LanguageSupport } from "@codemirror/language";
import { Decoration, EditorView, highlightActiveLineGutter, lineNumbers } from "@codemirror/view";
import { lookupSymbol, symbolLanguage, type SourceSymbol, type SymbolLookup } from "@archer/lang";
import { githubTreeUrl, type GitHubDirEntry, type GitHubSource } from "@/lib/githubApi";
import type { RepoLink } from "@/lib/github";
import { loadLanguage } from "@/lib/sourceLanguage";
import { baseName, crumbs, formatBytes, parentPath, sliceLines } from "@/lib/sourceView";
import { fileSymbols } from "@/lib/sourceSymbols";
import { CodeDialog } from "./CodeDialog";
import { CodeEditor, sourceHighlightStyle } from "./CodeMirror";
import { Button, GitHubMark, Icon, IconButton, Menu, Segmented, SwapIcon, cx } from "./ui";

/* ------------------------------------------------------------------ Data */

type Loaded = { ok: true; source: GitHubSource } | { ok: false; status: number; message: string };

// Reopening a file (or expanding a folder again) is instant. Failures are
// forgotten, so signing in or fixing access and trying again works.
const cache = new Map<string, Promise<Loaded>>();

const repoKey = (repo: RepoLink) => `${repo.owner}/${repo.name}@${repo.branch}`;

function fetchSource(repo: RepoLink, path: string): Promise<Loaded> {
  const key = `${repoKey(repo)}:${path}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const qs = new URLSearchParams({ repo: `${repo.owner}/${repo.name}`, branch: repo.branch, path });
  const p = fetch(`/api/github/source?${qs}`).then(
    async (res): Promise<Loaded> => {
      const body = (await res.json().catch(() => null)) as (GitHubSource & { error?: string }) | null;
      if (res.ok && body) return { ok: true, source: body };
      return { ok: false, status: res.status, message: body?.error ?? `GitHub couldn't be read (${res.status}).` };
    },
    (): Loaded => ({ ok: false, status: 0, message: "Couldn't reach Archer. Check your connection." }),
  );
  cache.set(key, p);
  void p.then((r) => {
    if (!r.ok) cache.delete(key);
  });
  return p;
}

/** A path's file or folder: null while it loads. */
function useSource(repo: RepoLink, path: string | null): Loaded | null {
  const key = path === null ? null : `${repoKey(repo)}:${path}`;
  const [state, setState] = useState<{ key: string; result: Loaded } | null>(null);
  useEffect(() => {
    if (path === null || key === null) return;
    let live = true;
    void fetchSource(repo, path).then((result) => {
      if (live) setState({ key, result });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state && state.key === key ? state.result : null;
}

const NO_EXTENSIONS: Extension = [];

type Lang = { name: string; support: LanguageSupport };

/** A file's grammar: undefined while it loads, null for plain text. */
function useLanguage(path: string | null): Lang | null | undefined {
  const [state, setState] = useState<{ path: string; lang: Lang | null } | null>(null);
  useEffect(() => {
    if (path === null) return;
    let live = true;
    loadLanguage(path).then(
      (l) => live && setState({ path, lang: l }),
      () => live && setState({ path, lang: null }),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return state && state.path === path ? state.lang : undefined;
}

/* ---------------------------------------------------------------- Viewer */

/** The lines a symbol's declarations cover (all of an overloaded one's). */
const symbolLines = (lookup: SymbolLookup | null) =>
  lookup && lookup.matches.length > 0
    ? { first: lookup.matches[0]!.line, last: Math.max(...lookup.matches.map((m) => m.endLine)) }
    : null;

export function SourceViewer({
  repo,
  path: root,
  symbol,
  onLink,
  onClose,
}: {
  repo: RepoLink;
  /** The `src` entry, as a repo path (`repoSource`). */
  path: string;
  /** The symbol it names (`file#Symbol`): the viewer opens on it. */
  symbol?: string;
  /** In the edit form: make the source this file's symbol (`file#Symbol`). */
  onLink?: (symbol: string) => void;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(root);
  // The symbol shown, in the file it's in; "Whole file" shows the rest around it.
  const [focus, setFocus] = useState<{ path: string; name: string } | null>(symbol ? { path: root, name: symbol } : null);
  const [whole, setWhole] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const rootSource = useSource(repo, root);
  const source = useSource(repo, current);
  const rootIsDir = rootSource?.ok === true && rootSource.source.kind === "dir";

  // Opening a file deep in the tree shows the folders it is in.
  const open = (path: string) => {
    setCurrent(path);
    setExpanded((prev) => {
      const next = new Set(prev);
      for (let p = parentPath(path); p.length > root.length; p = parentPath(p)) next.add(p);
      return next;
    });
  };
  const toggle = (path: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const file = source?.ok && source.source.kind === "file" ? source.source : null;
  const lang = useLanguage(file ? file.path : null);
  const lines = file?.content != null ? file.content.split("\n").length - (file.content.endsWith("\n") ? 1 : 0) : 0;
  const symbols = useMemo(
    () => (file?.content != null && lang ? fileSymbols(file.path, file.content, lang.support) : null),
    [file, lang],
  );
  const name = focus && focus.path === current ? focus.name : null;
  const lookup = name !== null && symbols ? lookupSymbol(symbols, name) : null;
  const range = symbolLines(lookup);
  const excerpt = range !== null && !whole;
  const fileHref = githubTreeUrl(repo.owner, repo.name, repo.branch, current);
  const href = file && range ? `${fileHref.replace("/tree/", "/blob/")}#L${range.first}-L${range.last}` : fileHref;
  const showSymbol = (n: string) => {
    setFocus({ path: current, name: n });
    setWhole(false);
  };

  return createPortal(
    <CodeDialog
      open
      onClose={onClose}
      kind="source"
      title={baseName(current) || repo.name}
      status={
        file?.content != null && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap text-xs text-ink-3 sm:inline-flex">
            {lang && <span className="rounded-sm bg-surface-2 px-1.5 py-px font-medium text-ink-2">{lang.name}</span>}
            <span>
              {lines.toLocaleString()} line{lines === 1 ? "" : "s"} · {formatBytes(file.size)}
            </span>
          </span>
        )
      }
      actions={
        <>
          <CopyPathButton path={current} />
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm font-medium text-ink-2 transition-colors duration-100 hover:bg-surface-2 hover:text-ink"
          >
            <GitHubMark className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Open on GitHub</span>
          </a>
        </>
      }
    >
      <Breadcrumb repo={repo} path={current} root={root} onOpen={open} />
      {file?.content != null && lang !== undefined && (name !== null || (symbols && symbols.length > 0)) && (
        <SymbolBar
          path={current}
          name={name}
          lookup={lookup}
          symbols={symbols}
          langName={lang?.name ?? null}
          whole={whole}
          onWhole={setWhole}
          onShow={showSymbol}
          linked={current === root ? (symbol ?? null) : undefined}
          onLink={onLink && current === root ? onLink : undefined}
        />
      )}
      <div className="flex min-h-0 flex-1">
        {rootIsDir && (
          <nav
            aria-label="Files"
            className="hidden w-64 shrink-0 overflow-auto border-r border-line bg-surface py-1.5 md:block"
          >
            <TreeRow
              depth={0}
              name={baseName(root) || repo.name}
              kind="dir"
              open
              selected={current === root}
              onClick={() => setCurrent(root)}
            />
            <TreeChildren
              repo={repo}
              path={root}
              depth={1}
              current={current}
              expanded={expanded}
              onOpen={open}
              onToggle={toggle}
            />
          </nav>
        )}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <Pane
            source={source}
            href={href}
            lang={lang}
            range={range}
            excerpt={excerpt}
            onOpen={open}
            canGoUp={current !== root && current.startsWith(root)}
            onUp={() => setCurrent(parentPath(current))}
          />
        </div>
      </div>
    </CodeDialog>,
    document.body,
  );
}

function CopyPathButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <IconButton
      label="Copy path"
      onClick={() => {
        void navigator.clipboard.writeText(path).then(() => setCopied(true));
      }}
    >
      <SwapIcon swapped={copied} from={<Icon.Copy />} to={<Icon.Check />} />
    </IconButton>
  );
}

/** owner/name @branch / folder / file — the folders inside the source open. */
function Breadcrumb({
  repo,
  path,
  root,
  onOpen,
}: {
  repo: RepoLink;
  path: string;
  root: string;
  onOpen: (path: string) => void;
}) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-line bg-surface px-3 text-sm md:px-4">
      <span className="inline-flex items-center gap-1.5 text-ink-2">
        <GitHubMark className="h-3.5 w-3.5" />
        {repo.owner}/{repo.name}
      </span>
      <span className="inline-flex items-center gap-1 rounded-sm bg-surface-2 px-1.5 py-px text-xs text-ink-3">
        <Icon.Branch className="h-3 w-3" />
        {repo.branch}
      </span>
      {crumbs(path, root).map((c, i, all) => (
        <span key={c.path} className="inline-flex items-center gap-1">
          <span className="text-ink-3">/</span>
          {c.inRoot && i < all.length - 1 ? (
            <button
              type="button"
              onClick={() => onOpen(c.path)}
              className="mono rounded-sm px-0.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
            >
              {c.name}
            </button>
          ) : (
            <span className={cx("mono px-0.5", i === all.length - 1 ? "font-medium text-ink" : "text-ink-3")}>
              {c.name}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Tree */

function TreeChildren({
  repo,
  path,
  depth,
  current,
  expanded,
  onOpen,
  onToggle,
}: {
  repo: RepoLink;
  path: string;
  depth: number;
  current: string;
  expanded: ReadonlySet<string>;
  onOpen: (path: string) => void;
  onToggle: (path: string) => void;
}) {
  const listing = useSource(repo, path);
  const pad = { paddingLeft: 10 + depth * 14 };
  if (!listing) return <div className="h-7 animate-pulse text-sm leading-7 text-ink-3" style={pad}>Loading…</div>;
  if (!listing.ok || listing.source.kind !== "dir")
    return <div className="py-1 pr-2 text-xs text-danger" style={pad}>{listing.ok ? "Not a folder" : listing.message}</div>;
  return (
    <>
      {listing.source.entries.map((e) => {
        const isDir = e.type === "dir";
        const isOpen = isDir && expanded.has(e.path);
        return (
          <div key={e.path}>
            <TreeRow
              depth={depth}
              name={e.name}
              kind={isDir ? "dir" : "file"}
              open={isOpen}
              selected={current === e.path}
              onClick={() => {
                if (isDir) onToggle(e.path);
                else onOpen(e.path);
              }}
              disabled={e.type === "submodule" || e.type === "symlink"}
            />
            {isOpen && (
              <TreeChildren
                repo={repo}
                path={e.path}
                depth={depth + 1}
                current={current}
                expanded={expanded}
                onOpen={onOpen}
                onToggle={onToggle}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

function TreeRow({
  depth,
  name,
  kind,
  open,
  selected,
  disabled,
  onClick,
}: {
  depth: number;
  name: string;
  kind: "dir" | "file";
  open?: boolean;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={name}
      aria-current={selected || undefined}
      className={cx(
        "flex h-7 w-full items-center gap-1.5 pr-2 text-left text-sm transition-colors duration-100 disabled:opacity-50",
        selected ? "bg-accent-soft font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
      )}
      style={{ paddingLeft: 10 + depth * 14 }}
    >
      {kind === "dir" ? (
        <>
          {open ? (
            <Icon.ChevronDown className="h-3 w-3 shrink-0 text-ink-3" />
          ) : (
            <Icon.ChevronRight className="h-3 w-3 shrink-0 text-ink-3" />
          )}
          {open ? (
            <Icon.FolderOpen className="h-3.5 w-3.5 shrink-0 text-accent" />
          ) : (
            <Icon.Folder className="h-3.5 w-3.5 shrink-0 text-accent" />
          )}
        </>
      ) : (
        <>
          <span className="w-3 shrink-0" />
          <Icon.File className="h-3.5 w-3.5 shrink-0 text-ink-3" />
        </>
      )}
      <span className="mono min-w-0 truncate">{name}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ Pane */

function Pane({
  source,
  href,
  lang,
  range,
  excerpt,
  onOpen,
  canGoUp,
  onUp,
}: {
  source: Loaded | null;
  href: string;
  lang: Lang | null | undefined;
  /** The symbol's lines: lit in the whole file, or all that's shown (`excerpt`). */
  range: { first: number; last: number } | null;
  excerpt: boolean;
  onOpen: (path: string) => void;
  canGoUp: boolean;
  onUp: () => void;
}) {
  if (!source)
    return (
      <Notice>
        <span className="animate-pulse">Loading from GitHub…</span>
      </Notice>
    );
  if (!source.ok)
    return (
      <Notice icon={<Icon.Alert className="h-5 w-5 text-ink-3" />} href={href}>
        {source.status === 401 ? "Sign in to read the code here." : source.message}
      </Notice>
    );
  const s = source.source;
  if (s.kind === "dir") return <Listing entries={s.entries} href={href} onOpen={onOpen} canGoUp={canGoUp} onUp={onUp} />;
  if (s.content === null)
    return (
      <Notice icon={<Icon.File className="h-5 w-5 text-ink-3" />} href={href}>
        {s.omitted === "binary"
          ? "This is a binary file, so there's no code to show."
          : `This file is too large to show here (${formatBytes(s.size)}).`}
      </Notice>
    );
  return <FileCode path={s.path} content={s.content} lang={lang} range={range} excerpt={excerpt} />;
}

const symbolLineTheme = EditorView.theme({
  ".cm-symbol-line": { backgroundColor: "var(--accent-soft)", boxShadow: "inset 2px 0 0 var(--accent)" },
});

/** Lights lines `first`–`last` of the document. */
const litLines = (first: number, last: number): Extension => [
  symbolLineTheme,
  EditorView.decorations.of((view) => {
    const b = new RangeSetBuilder<Decoration>();
    const doc = view.state.doc;
    const deco = Decoration.line({ class: "cm-symbol-line" });
    for (let n = Math.max(1, first); n <= Math.min(last, doc.lines); n++) b.add(doc.line(n).from, doc.line(n).from, deco);
    return b.finish();
  }),
];

/**
 * A file's code, highlighted. With a symbol's `range`, either just those
 * lines (`excerpt`, numbered as in the file) or the whole file scrolled to
 * them, lit.
 */
function FileCode({
  path,
  content,
  lang,
  range,
  excerpt,
}: {
  path: string;
  content: string;
  lang: Lang | null | undefined;
  range: { first: number; last: number } | null;
  excerpt: boolean;
}) {
  const offset = excerpt && range ? range.first - 1 : 0;
  const value = useMemo(
    () => (excerpt && range ? sliceLines(content, range.first, range.last) : content),
    [content, excerpt, range?.first, range?.last],
  );
  const extensions = useMemo<Extension>(
    () => [
      lang?.support ?? NO_EXTENSIONS,
      lineNumbers({ formatNumber: (n) => String(n + offset) }),
      highlightActiveLineGutter(),
      range && !excerpt ? litLines(range.first, range.last) : NO_EXTENSIONS,
    ],
    [lang, offset, range?.first, range?.last, excerpt],
  );
  return (
    <CodeEditor
      key={`${path}:${excerpt ? "excerpt" : "file"}:${range?.first ?? 0}:${range?.last ?? 0}`}
      value={value}
      readOnly
      lineNumbers={false}
      extensions={extensions}
      highlightStyle={sourceHighlightStyle}
      onViewReady={(view) => {
        if (!range || excerpt) return;
        const line = view.state.doc.line(Math.min(range.first, view.state.doc.lines));
        requestAnimationFrame(() =>
          view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 48 }) }),
        );
      }}
      className="min-h-0 flex-1 overflow-hidden"
    />
  );
}

/* ---------------------------------------------------------------- Symbols */

const KIND_LABEL: Record<SourceSymbol["kind"], string> = {
  function: "function",
  method: "method",
  class: "class",
  interface: "interface",
  struct: "struct",
  trait: "trait",
  enum: "enum",
  type: "type",
  module: "module",
  variable: "variable",
  constant: "constant",
  property: "property",
  macro: "macro",
};

/**
 * Above a file's code: the symbol it's open on (or why it can't be found),
 * Symbol / Whole file, the file's outline, and in the edit form "Link this
 * symbol".
 */
function SymbolBar({
  path,
  name,
  lookup,
  symbols,
  langName,
  whole,
  onWhole,
  onShow,
  linked,
  onLink,
}: {
  path: string;
  /** The symbol asked for, if any. */
  name: string | null;
  lookup: SymbolLookup | null;
  /** The file's symbols; null when Archer can't read its language. */
  symbols: SourceSymbol[] | null;
  langName: string | null;
  whole: boolean;
  onWhole: (whole: boolean) => void;
  onShow: (name: string) => void;
  /** The symbol the source names now (undefined: not the source's own file). */
  linked?: string | null;
  onLink?: (symbol: string) => void;
}) {
  const found = lookup && lookup.matches.length > 0 ? lookup.matches : null;
  const first = found?.[0];
  const last = found ? Math.max(...found.map((m) => m.endLine)) : 0;
  const file = baseName(path);
  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface px-3 py-1.5 text-sm md:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {name === null ? (
          <span className="text-ink-3">
            {symbols!.length} symbol{symbols!.length === 1 ? "" : "s"}
          </span>
        ) : first ? (
          <>
            <Icon.Symbol className="h-3.5 w-3.5 shrink-0 text-ink-2" />
            <span className="mono min-w-0 truncate font-medium text-ink">{name}</span>
            <span className="shrink-0 text-xs text-ink-3">
              {KIND_LABEL[first.kind]} · {first.line === last ? `line ${first.line}` : `lines ${first.line}–${last}`}
              {found!.length > 1 && ` · ${found!.length} declarations`}
            </span>
          </>
        ) : (
          <>
            <Icon.Warning className="h-3.5 w-3.5 shrink-0 text-warn" />
            <span className="min-w-0 text-ink-2">
              {symbols === null ? (
                <>
                  Archer can&apos;t find symbols in {langName ? `${langName} files` : file}, so this is the whole file.
                </>
              ) : (
                <>
                  No <span className="mono font-medium text-ink">{name}</span> in {file}, so this is the whole file.
                  {lookup!.suggestions.length > 0 && (
                    <>
                      {" "}
                      Did you mean{" "}
                      {lookup!.suggestions.map((s, i) => (
                        <span key={s}>
                          {i > 0 && " or "}
                          <button type="button" onClick={() => onShow(s)} className="mono font-medium text-ink underline">
                            {s}
                          </button>
                        </span>
                      ))}
                      ?
                    </>
                  )}
                </>
              )}
            </span>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {onLink && first && name !== null && name !== linked && (
          <Button size="sm" variant="primary" icon={<Icon.Link />} onClick={() => onLink(name)}>
            Link this symbol
          </Button>
        )}
        {first && (
          <Segmented
            label="Show"
            value={whole ? "file" : "symbol"}
            options={[
              { value: "symbol", label: "Symbol" },
              { value: "file", label: "Whole file" },
            ]}
            onChange={(v) => onWhole(v === "file")}
          />
        )}
        {symbols && symbols.length > 0 && (
          <Menu
            width={300}
            maxHeight={360}
            header={<p className="px-2 py-1 text-xs font-medium text-ink-3">Symbols in {file}</p>}
            items={symbols.map((sym) => {
              const depth = sym.name.split(".").length - 1;
              return {
                label: `${"\u2003".repeat(depth)}${sym.name.slice(sym.name.lastIndexOf(".") + 1)}`,
                hint: `${"\u2003".repeat(depth)}${KIND_LABEL[sym.kind]} · line ${sym.line}`,
                icon: sym.name === name ? <Icon.Check /> : undefined,
                onSelect: () => onShow(sym.name),
              };
            })}
            trigger={({ toggle }) => (
              <Button size="sm" icon={<Icon.Outline />} onClick={toggle}>
                Symbols
              </Button>
            )}
          />
        )}
      </div>
    </div>
  );
}

function Notice({ icon, href, children }: { icon?: ReactNode; href?: string; children: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center text-base text-ink-2">
        {icon}
        <p>{children}</p>
        {href && (
          <Button size="sm" icon={<GitHubMark />} onClick={() => window.open(href, "_blank", "noopener,noreferrer")}>
            Open on GitHub
          </Button>
        )}
      </div>
    </div>
  );
}

function Listing({
  entries,
  href,
  onOpen,
  canGoUp,
  onUp,
}: {
  entries: GitHubDirEntry[];
  href: string;
  onOpen: (path: string) => void;
  canGoUp: boolean;
  onUp: () => void;
}) {
  const counts = useMemo(() => {
    const dirs = entries.filter((e) => e.type === "dir").length;
    return { dirs, files: entries.length - dirs };
  }, [entries]);
  if (entries.length === 0) return <Notice href={href}>This folder is empty.</Notice>;
  const row =
    "flex h-9 w-full items-center gap-2.5 border-b border-line px-4 text-left text-base transition-colors duration-100";
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-surface">
      <p className="border-b border-line px-4 py-2 text-xs text-ink-3">
        {counts.dirs > 0 && `${counts.dirs} folder${counts.dirs === 1 ? "" : "s"}`}
        {counts.dirs > 0 && counts.files > 0 && ", "}
        {counts.files > 0 && `${counts.files} file${counts.files === 1 ? "" : "s"}`}
      </p>
      {canGoUp && (
        <button type="button" onClick={onUp} className={cx(row, "text-ink-2 hover:bg-surface-2")}>
          <Icon.ArrowUp className="h-4 w-4 text-ink-3" />
          <span className="mono">..</span>
        </button>
      )}
      {entries.map((e) => {
        const linked = e.type === "submodule" || e.type === "symlink";
        return (
          <button
            key={e.path}
            type="button"
            onClick={() => onOpen(e.path)}
            disabled={linked}
            className={cx(row, "text-ink hover:bg-surface-2 disabled:cursor-default disabled:text-ink-3")}
          >
            {e.type === "dir" ? (
              <Icon.Folder className="h-4 w-4 shrink-0 text-accent" />
            ) : (
              <Icon.File className="h-4 w-4 shrink-0 text-ink-3" />
            )}
            <span className="mono min-w-0 flex-1 truncate">{e.name}</span>
            <span className="shrink-0 text-xs text-ink-3">
              {e.type === "file" ? formatBytes(e.size) : linked ? e.type : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}
