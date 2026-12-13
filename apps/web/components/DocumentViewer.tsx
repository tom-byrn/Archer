"use client";

import { ArcherLogo } from "@/components/ArcherLogo";
import { allViews, findView, type SequenceNode } from "@archer/lang";
import { SequenceDiagram } from "./SequenceDiagram";
import { ViewCanvas } from "./ViewCanvas";
import { ViewSwitcher, type EditorView } from "./ViewSwitcher";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  compileForAgent,
  componentPaths,
  findComponent,
  findPlane,
  format,
  planePaths,
  type ArchDoc,
  type ComponentNode,
  type PlaneNode,
} from "@archer/lang";
import { lookupType } from "@archer/catalog";
import type { LinkState, TraceDirection } from "@/lib/deepLink";
import { reach, reachCount, withHolders } from "@/lib/reach";
import { linkReveal, linkTo, useDeepLink } from "@/lib/useDeepLink";
import type { RepoLink } from "@/lib/github";
import { toFlow } from "@/lib/toFlow";
import { deriveDoc } from "@/lib/useArchDoc";
import { displayColor, useIsDark } from "@/lib/useIsDark";
import { ArchCanvas, type CanvasCallbacks } from "./ArchCanvas";
import { ComponentDetails, PlaneDetails } from "./DetailPanel";
import { LogoProvider } from "./logos";
import { TraceBar, type Trace, type TraceControl } from "./Trace";
import { GlyphSwatch } from "./nodes";
import { Button, Chip, Icon, IconButton, Kbd, Menu, SidePanel, cx, relativeTime } from "./ui";

// The code pane starts closed; CodeMirror loads when it first opens.
const ArchSource = dynamic(() => import("./ArchSource").then((m) => m.ArchSource), { ssr: false });

const resolveType = (tag: string) => {
  const entry = lookupType(tag);
  return entry ? { color: entry.color, glyph: entry.glyph } : undefined;
};

const noop = () => {};

/**
 * Read-only presentation of a document: canvas, optional code pane, and a
 * details panel for the selected component. Used for public share links and
 * for workspace members with the viewer role. Catalog types draw with their
 * product logos (components/logos.tsx).
 */
export function DocumentViewer(props: DocumentViewerProps) {
  return (
    <LogoProvider>
      <DocumentView {...props} />
    </LogoProvider>
  );
}

interface DocumentViewerProps {
  title: string;
  source: string;
  updatedAt: number;
  /** When set, shows "Open in editor". */
  editHref?: string;
  backHref?: string;
  signedIn: boolean;
  /** Linked repository: shown in the header, turns `src` paths into GitHub links. */
  repo?: RepoLink | null;
}

function DocumentView({
  title,
  source,
  updatedAt,
  editHref,
  backHref,
  signedIn,
  repo = null,
}: DocumentViewerProps) {
  const isDark = useIsDark();
  const derived = useMemo(() => deriveDoc(source), [source]);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string[]>([]);
  /** The architecture, or one of the document's views (read-only, like the rest). */
  const [view, setView] = useState<EditorView>({ kind: "architecture" });
  const [viewSel, setViewSel] = useState<string | null>(null);
  const openRef = view.kind === "architecture" ? undefined : findView(derived.doc, view.id);
  const liveView: EditorView = openRef ? { kind: openRef.kind, id: openRef.node.id } : { kind: "architecture" };
  const [codeOpen, setCodeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  /** What a link that landed brings into view on the canvas. */
  const [reveal, setReveal] = useState<{ paths: string[]; nonce: number } | null>(null);
  const clearReveal = useCallback(() => setReveal(null), []);

  const liveFocus = useMemo(
    () =>
      focus.length > 0 && !componentPaths(derived.doc).has(focus.join(".")) ? [] : focus,
    [focus, derived],
  );
  const selectedPath =
    selected && (componentPaths(derived.doc).has(selected) || planePaths(derived.doc).has(selected))
      ? selected
      : null;

  /** What the selected component reaches, what reaches it, or both (lib/reach.ts); ends when the selection moves. */
  const [trace, setTrace] = useState<Trace | null>(null);
  useEffect(() => {
    if (trace !== null && trace.path !== selectedPath) setTrace(null);
  }, [trace, selectedPath]);
  const liveTrace = trace !== null && trace.path === selectedPath && !openRef ? trace : null;
  const traced = useMemo(
    () => (liveTrace ? reach(derived.doc, liveTrace.path, liveTrace.direction) : null),
    [liveTrace, derived.doc],
  );
  const found = traced && liveTrace ? reachCount(traced, liveTrace.path) : 0;
  const litNodes = useMemo(() => (traced ? withHolders(traced.components) : null), [traced]);
  useEffect(() => {
    if (!liveTrace) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTrace(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [liveTrace]);

  // Where the reader is, in the URL's hash, as in the editor.
  const here: LinkState = openRef
    ? { view: openRef.node.id, focus: [] }
    : {
        focus: liveFocus,
        ...(selectedPath ? { selected: { kind: "component", path: selectedPath } } : {}),
        ...(liveTrace ? { trace: liveTrace.direction } : {}),
      };
  const hash = useDeepLink(derived.doc, here, (link) => {
    const ref = link.view ? findView(derived.doc, link.view) : undefined;
    setView(ref ? { kind: ref.kind, id: ref.node.id } : { kind: "architecture" });
    setViewSel(null);
    setFocus((f) => (f.join(".") === link.focus.join(".") ? f : link.focus));
    const s = link.selected;
    setSelected(s?.kind === "component" ? s.path : null);
    setTrace(s?.kind === "component" && link.trace ? { path: s.path, direction: link.trace } : null);
    revealLink(link);
  });
  /** Pan and zoom to what a link (or a trace) picks out on the canvas. */
  const revealLink = (link: LinkState) => {
    const paths = linkReveal(derived.doc, link);
    if (paths.length > 0) setReveal((r) => ({ paths, nonce: (r?.nonce ?? 0) + 1 }));
  };
  /** Trace from a component (null: stop), and bring what it lights into view. */
  const traceFrom = (path: string, direction: TraceDirection | null) => {
    setTrace(direction ? { path, direction } : null);
    if (direction) revealLink({ focus: liveFocus, selected: { kind: "component", path }, trace: direction });
  };

  const flow = useMemo(
    () =>
      toFlow(derived.laidOut, {
        focus: liveFocus,
        resolveType,
        isDark,
        marks: (_p, c) => (c.kind === "component" && c.src?.length ? { src: c.src } : undefined),
      }),
    [derived, liveFocus, isDark],
  );

  const callbacks: CanvasCallbacks = useMemo(
    () => ({
      onNodesDragEnd: noop,
      onDrillIn: (path) => {
        const node = findComponent(derived.doc, path.split("."));
        if (node && node.children.length > 0) {
          setFocus(path.split("."));
          setSelected(null);
        }
      },
      // A component outside this one: open the canvas it's on, selected.
      onOpenContext: (path) => {
        setFocus(path.split(".").slice(0, -1));
        setSelected(path);
      },
      onSelectNode: (path) => setSelected(path),
      onSelectEdge: () => setSelected(null),
      onClearSelection: () => setSelected(null),
      onConnect: noop,
      onDelete: noop,
      onDropType: noop,
    }),
    [derived],
  );

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1600);
  }, []);
  const copyLink = () =>
    void navigator.clipboard.writeText(linkTo(hash)).then(
      () => notify("Copied link to here"),
      () => notify("Couldn't copy the link"),
    );
  const copy = (kind: "code" | "agent") => {
    const text = kind === "agent" ? compileForAgent(derived.doc) : format(derived.doc);
    void navigator.clipboard.writeText(text).then(() =>
      notify(kind === "agent" ? "Copied for agent" : "Copied .arch source"),
    );
  };

  const node = selectedPath
    ? (findComponent(derived.doc, selectedPath.split(".")) ?? findPlane(derived.doc, selectedPath.split(".")))
    : null;

  return (
    <div className="flex h-dvh flex-col overscroll-none bg-bg">
      <header className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-surface px-2">
        <Link
          href={backHref ?? "/"}
          className="flex h-7 shrink-0 items-center gap-2 rounded-md px-1.5 transition-colors hover:bg-surface-2"
        >
          <Icon.ChevronLeft className="h-4 w-4 text-ink-2 md:hidden" />
          <span className="hidden md:flex"><ArcherLogo className="text-[17px]" /></span>
        </Link>
        <span className="mx-1 hidden h-4 w-px bg-line md:block" />
        <span className="max-w-[38vw] truncate px-1 text-base font-medium text-ink md:max-w-[320px]">{title}</span>
        {allViews(derived.doc).length > 0 && (
          <>
            <Icon.ChevronRight className="hidden h-3 w-3 shrink-0 text-ink-3 md:block" />
            <ViewSwitcher
              view={liveView}
              doc={derived.doc}
              onChange={(v) => {
                setView(v);
                setViewSel(null);
              }}
            />
          </>
        )}
        <Chip className="ml-1">View only</Chip>
        {repo && (
          <a
            href={`https://github.com/${repo.owner}/${repo.name}/tree/${encodeURIComponent(repo.branch)}`}
            target="_blank"
            rel="noreferrer"
            className="mono ml-2 hidden max-w-[260px] truncate text-xs text-ink-3 hover:text-ink hover:underline md:inline"
            title="Linked repository"
          >
            {repo.owner}/{repo.name}
            <span className="opacity-70">@{repo.branch}</span>
          </a>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {toast ? (
            <span className="pr-2 text-xs text-accent">{toast}</span>
          ) : (
            <span className="hidden pr-2 text-xs text-ink-3 md:inline">Updated {relativeTime(updatedAt)}</span>
          )}
          <IconButton label={codeOpen ? "Hide code" : "Show code"} onClick={() => setCodeOpen((o) => !o)} active={codeOpen}>
            <Icon.Code />
          </IconButton>
          <Menu
            width={240}
            items={[
              {
                label: "Copy link to here",
                hint: "Opens what you're looking at",
                icon: <Icon.Link />,
                onSelect: copyLink,
              },
              "separator",
              {
                label: "Copy for agent",
                hint: derived.valid ? "Layout included, guide prepended" : "Document has validation errors",
                icon: <Icon.Sparkle />,
                disabled: !derived.valid,
                onSelect: () => copy("agent"),
              },
              { label: "Copy .arch source", icon: <Icon.Copy />, onSelect: () => copy("code") },
              "separator",
              { label: "Download PNG", icon: <Icon.Download />, onSelect: () => exportRef.current?.() },
            ]}
            trigger={({ open, toggle }) => (
              <Button size="sm" onClick={toggle} aria-expanded={open} className="pr-2">
                Export
                <Icon.ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </Button>
            )}
          />
          {editHref && (
            <Link
              href={editHref}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-2"
            >
              <Icon.Pencil className="h-3.5 w-3.5" />
              Open in editor
            </Link>
          )}
          {!signedIn && (
            <Link
              href="/sign-in"
              className="inline-flex h-7 items-center rounded-md px-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {codeOpen && (
          <div
            className="absolute inset-0 z-20 flex flex-col border-line md:static md:w-[400px] md:shrink-0 md:border-r"
            style={{ background: "var(--code-bg)" }}
          >
            <div className="flex h-8 shrink-0 items-center border-b border-line px-3">
              <span className="mono text-xs text-ink-3">.arch</span>
              <Chip className="ml-2">read-only</Chip>
            </div>
            <div className="min-h-0 flex-1">
              <ArchSource value={source} className="h-full" />
            </div>
          </div>
        )}
        <main className="relative flex min-w-0 flex-1 flex-col">
          {openRef ? (
            openRef.kind === "sequence" ? (
              <div className="relative min-h-0 flex-1 overflow-auto bg-ground" style={{ backgroundImage: "radial-gradient(var(--dot) 1px, transparent 1px)", backgroundSize: "20px 20px" }}>
                <div className="inline-block min-w-full px-10 pb-16 pt-8">
                  <SequenceDiagram spacious className="mx-auto" doc={derived.doc} sequence={openRef.node as SequenceNode} selected={viewSel} onSelect={setViewSel} />
                </div>
              </div>
            ) : (
              <ViewCanvas
                key={openRef.node.id}
                doc={derived.doc}
                view={{ kind: openRef.kind, node: openRef.node } as Parameters<typeof ViewCanvas>[0]["view"]}
                selected={viewSel}
                onSelect={setViewSel}
                mutateWith={() => undefined}
                readOnly
              />
            )
          ) : (
          <>
          {liveFocus.length > 0 && (
            <nav className="flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto whitespace-nowrap border-b border-line bg-surface px-2 text-sm">
              <button
                type="button"
                onClick={() => setFocus([])}
                className="shrink-0 rounded-sm px-1.5 py-0.5 text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                {derived.doc.title}
              </button>
              {liveFocus.map((seg, i) => (
                <span key={i} className="flex shrink-0 items-center gap-0.5">
                  <Icon.ChevronRight className="h-3 w-3 text-ink-3" />
                  <button
                    type="button"
                    title={liveFocus.slice(0, i + 1).join(".")}
                    onClick={() => setFocus(liveFocus.slice(0, i + 1))}
                    className={cx(
                      "rounded-sm px-1.5 py-0.5 transition-colors hover:bg-surface-2",
                      i === liveFocus.length - 1 ? "font-medium text-ink" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {findComponent(derived.doc, liveFocus.slice(0, i + 1))?.name ?? seg}
                  </button>
                </span>
              ))}
              <span className="ml-auto hidden items-center gap-1.5 pl-2 text-xs text-ink-3 md:flex">
                <Kbd>esc</Kbd> up a level
              </span>
              <Button
                size="sm"
                variant="ghost"
                icon={<Icon.ChevronLeft />}
                className="ml-auto shrink-0 md:hidden"
                onClick={() => setFocus((f) => f.slice(0, -1))}
              >
                Up
              </Button>
            </nav>
          )}
          <div
            className="relative min-h-0 flex-1 bg-ground"
            onKeyDown={(e) => {
              // With a trace on, Esc ends it instead (above).
              if (e.key === "Escape" && !liveTrace) setFocus((f) => f.slice(0, -1));
            }}
          >
            <ArchCanvas
              key={liveFocus.join(".")}
              nodes={flow.nodes}
              edges={flow.edges}
              title={title}
              callbacks={callbacks}
              isDark={isDark}
              selectedPath={selectedPath}
              highlightedEdges={traced?.connections ?? null}
              spotlightNodes={litNodes}
              reveal={reveal}
              onRevealed={clearReveal}
              exportRef={exportRef}
              readOnly
            />
            {liveTrace && (
              <TraceBar
                name={(findComponent(derived.doc, liveTrace.path.split("."))?.name ?? liveTrace.path)}
                direction={liveTrace.direction}
                found={found}
                link={() => linkTo(hash)}
                onClose={() => setTrace(null)}
              />
            )}
          </div>
          </>
          )}
        </main>
        {!openRef && node && selectedPath && (
          <Details
            doc={derived.doc}
            path={selectedPath}
            node={node}
            onClose={() => setSelected(null)}
            onOpen={
              node.kind === "component" && node.children.length > 0
                ? () => {
                    setFocus(selectedPath.split("."));
                    setSelected(null);
                  }
                : undefined
            }
            onSelectComponent={(path) => {
              setFocus(path.split(".").slice(0, -1));
              setSelected(path);
            }}
            trace={
              node.kind === "component"
                ? {
                    current: liveTrace ? { direction: liveTrace.direction, found } : null,
                    onChange: (d) => traceFrom(selectedPath, d),
                  }
                : undefined
            }
            repo={repo}
          />
        )}
      </div>
    </div>
  );
}

function Details({
  doc,
  path,
  node,
  onClose,
  onOpen,
  onSelectComponent,
  trace,
  repo,
}: {
  doc: ArchDoc;
  path: string;
  node: ComponentNode | PlaneNode;
  onClose: () => void;
  onOpen?: () => void;
  /** Show another component (a connection's far end), on the canvas it's on. */
  onSelectComponent: (path: string) => void;
  trace?: TraceControl;
  repo: RepoLink | null;
}) {
  const isDark = useIsDark();
  const accent = displayColor(lookupType(node.type)?.color, isDark) ?? "#64748b";
  return (
    <SidePanel className="md:w-[300px]">
      <div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-line px-3">
        <GlyphSwatch tag={node.type} box={24} size={14} background={`${accent}24`} className="rounded-md" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold text-ink">{node.name ?? node.id}</div>
          <div className="mono truncate text-xs text-ink-3">
            {node.kind === "plane" ? `plane · ${path}` : path}
          </div>
        </div>
        <IconButton label="Close" onClick={onClose}>
          <Icon.Close />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {node.kind === "plane" ? (
          <PlaneDetails doc={doc} path={path} plane={node} />
        ) : (
          <ComponentDetails
            node={node}
            repo={repo}
            onOpen={onOpen}
            connections={{ doc, path, onSelectComponent }}
            trace={trace}
          />
        )}
      </div>
    </SidePanel>
  );
}
