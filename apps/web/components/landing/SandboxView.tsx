"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  viewPositions,
  type ArchDoc,
  type FlowNode,
  type ModelNode,
  type ViewRef,
} from "@archer/lang";
import { fitScale } from "@/lib/fitScale";
import type { ResolveType } from "@/lib/flowLook";
import { FlowCanvas, type FlowWalk } from "../FlowCanvas";
import { ModelDiagram } from "../ViewDiagrams";

/** Space around the diagram. */
const PAD = 16;
/** Kept clear under the diagram for the toolbar, so it never covers a node. */
const TOOLBAR = 60;
/** Smaller than this and the stage scrolls instead (phones). */
const MIN_ZOOM = 0.6;

/**
 * One of the document's views in the landing sandbox, in place of the
 * architecture canvas: a flow on the editor's own flow canvas, fitted to the
 * box and read-only (it still plays), or a data model shrunk to fit. Editing
 * is available in the full sandbox.
 */
export function SandboxView({
  doc,
  view,
  selected,
  onSelect,
  resolveType,
  walk,
  onWalk,
  onShowOnArchitecture,
}: {
  doc: ArchDoc;
  view: ViewRef;
  /** What is selected: a node, arrow or group key (lib/viewKeys.ts). */
  selected: string | null;
  onSelect: (key: string | null) => void;
  resolveType?: ResolveType;
  /** The flow's walk, when it is playing. */
  walk?: FlowWalk | null;
  onWalk?: (walk: FlowWalk | null) => void;
  /** Carry the walk on over the architecture. */
  onShowOnArchitecture?: (path: string[]) => void;
}) {
  const id = view.node.id;
  const placed = useMemo(() => viewPositions(doc, id), [doc, id]);

  if (view.kind === "flow")
    return (
      <div className="landing-view absolute inset-0 flex flex-col">
        <FlowCanvas
          doc={doc}
          flow={view.node as FlowNode}
          selected={selected}
          onSelect={onSelect}
          readOnly
          embedded
          resolveType={resolveType}
          walk={walk}
          onWalk={onWalk}
          onShowOnArchitecture={onShowOnArchitecture}
        />
      </div>
    );

  return (
    <div className="landing-view absolute inset-0">
      <FitStage onBackground={() => onSelect(null)}>
        {(zoom) => (
          <ModelDiagram doc={doc} selected={selected} onSelect={onSelect} placed={placed} zoom={zoom} model={view.node as ModelNode} />
        )}
      </FitStage>
      <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink-3 shadow-md">
        Select a table or relationship
      </div>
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
