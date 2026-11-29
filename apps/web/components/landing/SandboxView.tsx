"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  clearViewLayout,
  placeViewNode,
  setFlowNode,
  viewPositions,
  type ArchDoc,
  type FlowNode,
  type MachineNode,
  type ModelNode,
  type SequenceNode,
  type ViewRef,
} from "@archer/lang";
import { fitScale } from "@/lib/fitScale";
import { StateSimulatorBar } from "../PlaybackBar";
import { SequenceDiagram } from "../SequenceDiagram";
import { FlowDiagram, ModelDiagram, StatesDiagram } from "../ViewDiagrams";
import { Icon } from "../ui";

/** Space around the diagram. */
const PAD = 16;
/** Kept clear under the diagram for the toolbar, so it never covers a node. */
const TOOLBAR = 60;
/** Smaller than this and the stage scrolls instead (phones). */
const MIN_ZOOM = 0.6;

/**
 * One of the document's views in the landing sandbox, in place of the
 * architecture canvas: the editor's own diagram, shrunk to fit the box, with
 * a toolbar to play it on the architecture (sequences, flows) or simulate it
 * (state machines). Nodes of flows, state machines and data models drag, and
 * where they land is written to the layout block, like the canvas's.
 */
export function SandboxView({
  doc,
  view,
  selected,
  onSelect,
  mutate,
  onPlay,
  sim,
  onSim,
}: {
  doc: ArchDoc;
  view: ViewRef;
  /** The selected step (address key), or node / edge (`n:` / `e:` key). */
  selected: string | null;
  onSelect: (key: string | null) => void;
  mutate: (fn: (doc: ArchDoc) => ArchDoc) => boolean;
  /** Play this sequence or flow on the architecture. */
  onPlay: () => void;
  /** A state machine being simulated: the states stepped through, the last one current. */
  sim: string[] | null;
  onSim: (path: string[] | null) => void;
}) {
  const id = view.node.id;
  const placed = useMemo(() => viewPositions(doc, id), [doc, id]);
  const place = (node: string, at: [number, number], lane?: string | null) =>
    mutate((d) => {
      let next = placeViewNode(d, id, node, at);
      // A flow node dropped in another lane moves to it: its `in` changes.
      if (view.kind === "flow" && lane !== undefined) {
        const n = (view.node as FlowNode).nodes.find((x) => x.id === node);
        if ((n?.lane ? n.lane.join(".") : null) !== lane)
          next = setFlowNode(next, id, node, { lane: lane === null ? null : lane.split(".") });
      }
      return next;
    });

  const diagram = (zoom: number) => {
    const common = { doc, selected, onSelect, placed, onPlace: place, zoom };
    if (view.kind === "sequence")
      return <SequenceDiagram doc={doc} sequence={view.node as SequenceNode} selected={selected} onSelect={onSelect} />;
    if (view.kind === "flow") return <FlowDiagram {...common} flow={view.node as FlowNode} />;
    if (view.kind === "states")
      return <StatesDiagram {...common} machine={view.node as MachineNode} current={sim ? sim[sim.length - 1] : null} />;
    return <ModelDiagram {...common} model={view.node as ModelNode} />;
  };

  const machine = view.kind === "states" ? (view.node as MachineNode) : undefined;
  const simulate = () => {
    const first = machine?.states.find((s) => s.initial) ?? machine?.states[0];
    if (!first) return;
    onSelect(null);
    onSim([first.id]);
  };

  return (
    <div className="landing-view absolute inset-0">
      <FitStage onBackground={() => onSelect(null)}>{diagram}</FitStage>
      {machine && sim ? (
        <StateSimulatorBar machine={machine} path={sim} onPath={onSim} onClose={() => onSim(null)} />
      ) : (
        <div
          role="toolbar"
          aria-label={`${view.node.name ?? id} tools`}
          className="absolute bottom-3 left-1/2 z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-md"
        >
          {view.kind === "sequence" || view.kind === "flow" ? (
            <ToolButton onClick={onPlay} title={`Play this ${view.kind} on the architecture`}>
              <Icon.Play className="h-3.5 w-3.5 text-accent" /> Play on the architecture
            </ToolButton>
          ) : view.kind === "states" ? (
            <ToolButton onClick={simulate} title="Step through the machine's transitions">
              <Icon.Play className="h-3.5 w-3.5 text-accent" /> Simulate
            </ToolButton>
          ) : (
            <span className="px-2 text-sm text-ink-3">Drag a table to move it</span>
          )}
          {placed.size > 0 && (
            <>
              <span className="mx-1 h-4 w-px shrink-0 bg-line" />
              <ToolButton
                onClick={() => mutate((d) => clearViewLayout(d, id))}
                title="Forget where nodes were dragged: lay the view out automatically"
              >
                <Icon.Layout className="h-3.5 w-3.5" /> Tidy
              </ToolButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Draws its child (a diagram of a fixed pixel size) as large as fits, up to
 * its own size, centred above the toolbar. Below MIN_ZOOM it stops shrinking
 * and the stage scrolls. The child gets the zoom, so drags can follow the
 * pointer.
 */
function FitStage({
  children,
  onBackground,
}: {
  children: (zoom: number) => ReactNode;
  onBackground: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ bw: 0, bh: 0, w: 0, h: 0 });

  // Measured before paint, so the diagram never shows at the wrong size. The
  // child sizes itself (inline width and height); transforms don't change that.
  useLayoutEffect(() => {
    const b = box.current;
    const content = inner.current?.firstElementChild as HTMLElement | null | undefined;
    if (!b || !content) return;
    const measure = () =>
      setSize({ bw: b.clientWidth, bh: b.clientHeight, w: content.offsetWidth, h: content.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  const zoom = fitScale(
    { w: size.w, h: size.h },
    { w: size.bw - PAD * 2, h: size.bh - PAD - TOOLBAR },
    MIN_ZOOM,
  );
  const background = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onBackground();
  };
  return (
    <div
      ref={box}
      className="absolute inset-0 overflow-auto"
      style={{
        backgroundImage: "radial-gradient(var(--dot) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
      onClick={background}
    >
      <div
        className="flex min-h-full w-max min-w-full"
        style={{ padding: `${PAD}px ${PAD}px ${TOOLBAR}px` }}
        onClick={background}
      >
        <div className="m-auto shrink-0" style={{ width: size.w * zoom, height: size.h * zoom }}>
          <div ref={inner} style={{ transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
            {children(zoom)}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToolButton({ children, onClick, title }: { children: ReactNode; onClick: () => void; title: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm text-ink transition-colors hover:bg-surface-2"
    >
      {children}
    </button>
  );
}
