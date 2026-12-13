"use client";

import { useCallback, useMemo, useState } from "react";
import { ComponentTree } from "../Explorer";
import {
  addConnection,
  autoLayout,
  findComponent,
  findView,
  format,
  moveComponent,
  parse,
  pathToString,
  planePathOf,
  removeConnection,
  sequenceMessages,
  setComponentMeta,
  setConnectionMeta,
  setPlane,
  type FlowNode,
  type SequenceNode,
  type ViewRef,
} from "@archer/lang";
import { lookupType } from "@archer/catalog";
import { ArchCanvas, type CanvasCallbacks } from "../ArchCanvas";
import { FlowPlaybackBar, PlaybackBar } from "../PlaybackBar";
import { Icon, cx } from "../ui";
import { LANDING_SAMPLE, LANDING_SAMPLE_NARROW } from "@/lib/landingSample";
import { resolveDropTarget } from "@/lib/dropTarget";
import {
  flowStart,
  playbackMotion,
  playbackSpotlight,
  type FlowPlayback,
  type PlaybackStep,
  type SequencePlayback,
} from "@/lib/playback";
import { spanLines, viewItemLines, viewLines } from "@/lib/sourceLines";
import { toFlow } from "@/lib/toFlow";
import { deriveDoc, useArchDoc } from "@/lib/useArchDoc";
import { useIsDark } from "@/lib/useIsDark";
import { SandboxInspector, type SandboxSelection } from "./SandboxInspector";
import { sandboxTabs } from "@/lib/sandboxTabs";
import { SandboxHeader } from "./SandboxTabs";
import { SandboxView } from "./SandboxView";
import { SourcePane } from "./SourcePane";

// Canonical form up front, so the first drag changes one line instead of reflowing the file.
const canonical = (source: string) => {
  try {
    return format(autoLayout(parse(source).doc));
  } catch {
    return source;
  }
};

/** How much of the canvas's bottom edge a playback bar covers (its card and margin). */
const PLAYBACK_BAR = 104;

const resolveType = (tag: string) => {
  const entry = lookupType(tag);
  return entry ? { color: entry.color, glyph: entry.glyph } : undefined;
};

/**
 * The real canvas on a local document: no account, nothing saved. Its tabs
 * open the document's views (a sequence, a flow, a state machine, a data
 * model) in the canvas's place; sequences and flows play back on the
 * architecture. The code beside it is the one file behind all of them: it
 * follows along, lighting the open view's block and whatever is selected or
 * playing.
 */
export default function Sandbox() {
  // Client-only component (loaded with ssr: false), so the viewport is known at first render.
  const [initial] = useState(() =>
    canonical(
      window.matchMedia("(max-width: 639px)").matches ? LANDING_SAMPLE_NARROW : LANDING_SAMPLE,
    ),
  );
  const { source, setSource, mutate } = useArchDoc(initial);
  const isDark = useIsDark();
  const [showSource, setShowSource] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<number | null>(null);
  // Bumped on reset so the canvas remounts and fits the view again.
  const [epoch, setEpoch] = useState(0);
  /** The view open in the canvas's place (its id); null for the architecture. */
  const [viewId, setViewId] = useState<string | null>(null);
  /** What's selected in that view. */
  const [viewSel, setViewSel] = useState<string | null>(null);
  const [seqPlay, setSeqPlay] = useState<SequencePlayback | null>(null);
  const [flowPlay, setFlowPlay] = useState<FlowPlayback | null>(null);
  /** The open state machine's simulation: the states stepped through. */
  const [sim, setSim] = useState<string[] | null>(null);

  const derived = useMemo(() => deriveDoc(source), [source]);
  const doc = derived.doc;
  const open = useMemo(() => (viewId === null ? undefined : findView(doc, viewId)), [doc, viewId]);
  const tabs = useMemo(() => sandboxTabs(doc), [doc]);

  // Playing on the architecture: a sequence message by message, or a flow node by node.
  const playingSeq = seqPlay ? doc.sequences.find((q) => q.id === seqPlay.id) : undefined;
  const playingFlow = flowPlay ? doc.flows.find((f) => f.id === flowPlay.id) : undefined;
  const playStep = useMemo((): PlaybackStep | null => {
    if (open) return null;
    if (playingFlow && flowPlay) return { kind: "flow", flow: playingFlow, path: flowPlay.path };
    if (playingSeq && seqPlay) return { kind: "sequence", sequence: playingSeq, step: seqPlay.step };
    return null;
  }, [open, playingFlow, flowPlay, playingSeq, seqPlay]);
  const playMotion = useMemo(() => (playStep ? playbackMotion(doc, playStep) : null), [doc, playStep]);
  const playNodes = useMemo(() => (playStep ? playbackSpotlight(playStep) : null), [playStep]);

  const flow = useMemo(
    () => toFlow(derived.laidOut, { resolveType, isDark }),
    [derived, isDark],
  );
  const edgeKey = flow.edges.find(e => e.data?.index === selectedEdge)?.data?.key;
  const canvasSelection = useMemo(() => ({
    nodes: selected ? [selected] : [],
    edges: edgeKey ? [edgeKey] : [],
  }), [selected, edgeKey]);
  const nameOf = useCallback((path: string[]) => findComponent(doc, path)?.name ?? pathToString(path), [doc]);

  // What the inspector edits; null once the selection no longer resolves.
  const selection: SandboxSelection | null = useMemo(() => {
    if (selected !== null) {
      const node = findComponent(doc, selected.split("."));
      return node ? { kind: "node", name: node.name ?? node.id, type: node.type } : null;
    }
    if (selectedEdge !== null) {
      const conn = doc.connections[selectedEdge];
      return conn
        ? {
            kind: "edge",
            name: `${nameOf(conn.source)} → ${nameOf(conn.target)}`,
            type: conn.type,
          }
        : null;
    }
    return null;
  }, [doc, selected, selectedEdge, nameOf]);

  // The code pane follows: the block of the view open (or playing) stays lit,
  // and the lines of what's selected or playing are picked out.
  const playingView = useMemo(
    (): ViewRef | undefined =>
      playStep?.kind === "flow"
        ? { kind: "flow", node: playStep.flow }
        : playStep?.kind === "sequence"
          ? { kind: "sequence", node: playStep.sequence }
          : undefined,
    [playStep],
  );
  const focusView = open ?? playingView;
  const focus = useMemo(() => (focusView ? viewLines(doc, focusView) : null), [doc, focusView]);
  const marked = useMemo(() => {
    if (open) {
      if (viewSel !== null) return viewItemLines(open, viewSel);
      if (open.kind === "states" && sim) return viewItemLines(open, `n:${sim[sim.length - 1]}`);
      return null;
    }
    if (playStep?.kind === "sequence") {
      const m = sequenceMessages(playStep.sequence)[playStep.step];
      return m ? spanLines(m.step.span) : null;
    }
    if (playStep?.kind === "flow" && playingView)
      return viewItemLines(playingView, `n:${playStep.path[playStep.path.length - 1]}`);
    if (selected !== null) {
      const c = findComponent(doc, selected.split("."));
      return c ? spanLines(c.span) : null;
    }
    if (selectedEdge !== null) {
      const c = doc.connections[selectedEdge];
      return c ? spanLines(c.span) : null;
    }
    return null;
  }, [doc, open, viewSel, sim, playStep, playingView, selected, selectedEdge]);

  const stopPlaying = () => {
    setSeqPlay(null);
    setFlowPlay(null);
  };
  /** Open a view (null: the architecture), starting fresh there. */
  const goTo = (id: string | null) => {
    setViewId(id);
    setViewSel(null);
    setSim(null);
    setSelected(null);
    setSelectedEdge(null);
    stopPlaying();
  };
  /** Play the open sequence or flow on the architecture, from the top. */
  const play = (view: ViewRef) => {
    goTo(null);
    if (view.kind === "sequence") {
      if (sequenceMessages(view.node as SequenceNode).length > 0)
        setSeqPlay({ id: view.node.id, step: 0, playing: true });
    } else if (view.kind === "flow") {
      const first = flowStart(view.node as FlowNode);
      if (first) setFlowPlay({ id: view.node.id, path: [first], playing: true });
    }
  };

  const callbacks: CanvasCallbacks = useMemo(
    () => ({
      onNodesDragEnd: (moves) =>
        mutate((d) => {
          const dragged = moves.map((m) => m.path.split("."));
          // Every landing spot is decided on the doc as it was, before any of them moves.
          const targets = moves.map(({ info }) =>
            resolveDropTarget(d, info.center, {
              exclude: dragged,
              topLeft: info.topLeft,
              sizeGrid: info.sizeGrid,
            }),
          );
          return dragged.reduce((acc, segs, i) => {
            const target = targets[i]!;
            const plane = planePathOf(acc, segs);
            // Onto a plane, off one, or just somewhere else on it.
            if ((target.plane ?? null) !== (plane ? plane[plane.length - 1] : null))
              return setPlane(acc, segs, target.plane ?? null, target.at);
            return target.at ? moveComponent(acc, segs, target.at) : acc;
          }, d);
        }),
      onConnect: (s, t) => mutate((d) => addConnection(d, s.split("."), t.split("."))),
      // Picking something out ends playback: the inspector takes the bar's place.
      onSelectNode: (path) => {
        setSelected(path);
        setSelectedEdge(null);
        setSeqPlay(null);
        setFlowPlay(null);
      },
      onClearSelection: () => {
        setSelected(null);
        setSelectedEdge(null);
      },
      onDrillIn: () => {},
      onSelectEdge: (index) => {
        setSelectedEdge(index);
        setSelected(null);
        setSeqPlay(null);
        setFlowPlay(null);
      },
      onDelete: () => {},
      onDropType: () => {},
    }),
    [mutate],
  );

  return (
    <div className="landing-sandbox">
      <SandboxHeader
        tabs={tabs}
        active={open?.node.id ?? null}
        onChange={goTo}
        showSource={showSource}
        onSource={() => setShowSource(!showSource)}
        onReset={source === initial ? undefined : () => {
          setSource(initial);
          goTo(viewId);
          setEpoch(e => e + 1);
        }}
      />
      <div className={cx("landing-stage", showSource && "show-source")}>
        {showSource ? (
          <SourcePane
            source={source}
            title="architecture.arch"
            focus={focus}
            marked={marked}
            className="h-[220px] border-b border-line lg:h-[528px] lg:border-r lg:border-b-0"
          />
        ) : (
          <aside aria-label="Explorer" className="hidden h-[528px] overflow-y-auto border-r border-line px-3 py-5 lg:block">
            <h2 className="eyebrow mx-2 mb-2">Explorer</h2>
            <ComponentTree doc={doc} selected={selected} onGo={path => {
              goTo(null);
              setSelected(path);
            }} />
            <h2 className="eyebrow mt-4 mb-2 border-t border-line px-2 pt-5">Connections</h2>
            {doc.connections.map((conn, index) => (
              <button type="button" key={index} aria-pressed={selectedEdge === index}
                className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-ink-2 hover:bg-surface-2 aria-pressed:bg-surface-3 aria-pressed:text-ink"
                onClick={() => {
                  goTo(null);
                  setSelectedEdge(index);
                }}>
                {nameOf(conn.source)}
                <Icon.ArrowRight className="size-3.5 text-ink-3" />
                {nameOf(conn.target)}
              </button>
            ))}
          </aside>
        )}
        <div className="relative h-[420px] overflow-hidden bg-ground sm:h-[528px]">
          {open ? (
            <SandboxView
              key={open.node.id}
              doc={doc}
              view={open}
              selected={viewSel}
              onSelect={setViewSel}
              mutate={mutate}
              onPlay={() => play(open)}
              sim={sim}
              onSim={setSim}
            />
          ) : (
            <div key="architecture" className="landing-view absolute inset-0 flex flex-col">
              <div className="min-h-0 flex-1">
                <ArchCanvas
                  key={epoch}
                  nodes={flow.nodes}
                  edges={flow.edges}
                  title="Acme"
                  callbacks={callbacks}
                  isDark={isDark}
                  selection={canvasSelection}
                  spotlightNodes={playNodes}
                  playback={playMotion}
                  embedded
                  fitBottom={playStep ? PLAYBACK_BAR : 0}
                />
              </div>
              {playingFlow && flowPlay ? (
                <FlowPlaybackBar
                  doc={doc}
                  flow={playingFlow}
                  path={flowPlay.path}
                  playing={flowPlay.playing}
                  onPath={(path) => setFlowPlay((p) => (p ? { ...p, path } : p))}
                  onPlayingChange={(on) => setFlowPlay((p) => (p ? { ...p, playing: on } : p))}
                  onOpen={() => {
                    const last = flowPlay.path[flowPlay.path.length - 1];
                    goTo(playingFlow.id);
                    if (last) setViewSel(`n:${last}`);
                  }}
                  onClose={() => setFlowPlay(null)}
                />
              ) : playingSeq && seqPlay ? (
                <PlaybackBar
                  doc={doc}
                  sequence={playingSeq}
                  step={seqPlay.step}
                  playing={seqPlay.playing}
                  onStep={(step) => setSeqPlay((p) => (p ? { ...p, step } : p))}
                  onPlayingChange={(on) => setSeqPlay((p) => (p ? { ...p, playing: on } : p))}
                  onOpen={() => {
                    const m = sequenceMessages(playingSeq)[seqPlay.step];
                    goTo(playingSeq.id);
                    if (m) setViewSel(m.address.join("."));
                  }}
                  onClose={() => setSeqPlay(null)}
                />
              ) : (
                selection && (
                  <SandboxInspector
                    selection={selection}
                    onSetType={(type) =>
                      mutate((d) =>
                        selected !== null
                          ? setComponentMeta(d, selected.split("."), { type })
                          : selectedEdge !== null
                            ? setConnectionMeta(d, selectedEdge, { type })
                            : d,
                      )
                    }
                    onDelete={
                      selectedEdge !== null
                        ? () => {
                            mutate((d) => removeConnection(d, selectedEdge));
                            setSelectedEdge(null);
                          }
                        : undefined
                    }
                  />
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
