"use client";

import { useMemo, useRef, useState } from "react";
import { findComponent, resolveColor, type ArchDoc, type ModelNode } from "@archer/lang";
import { ENTITY_HEAD, FIELD_ROW, layoutModel, VIEW_CELL, type Box, type Placed } from "../lib/graphLayout";
import { nodeKey } from "../lib/viewKeys";
import { Glyph } from "./nodes";
import { cx } from "./ui";

/**
 * A data model's diagram: reference lines in one SVG, entities as HTML over
 * it. Selection is a key (lib/viewKeys.ts): `n:<id>` for an entity.
 */

interface DiagramProps {
  doc: ArchDoc;
  selected: string | null;
  onSelect?: (key: string | null) => void;
  className?: string;
  /** Placed positions by node id (grid cells), from the layout block. */
  placed?: Placed;
  /** Drag an entity to place it (absent: they don't move). `at` is in grid cells. */
  onPlace?: (id: string, at: [number, number]) => void;
  /** The scale it's drawn at (a diagram shrunk to fit), so a dragged node keeps up with the pointer. */
  zoom?: number;
}

/**
 * Drag to place: a node follows the pointer, and on release reports where it
 * landed. A press that doesn't move is a click (select). Returns the boxes as
 * they are mid-drag, so edges follow the node.
 */
function useNodeDrag(
  boxes: Map<string, Box>,
  onSelect: ((key: string | null) => void) | undefined,
  onDrop: ((id: string, box: Box) => void) | undefined,
  zoom = 1,
) {
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const start = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const live = useMemo(() => {
    if (!drag) return boxes;
    const b = boxes.get(drag.id);
    if (!b) return boxes;
    const out = new Map(boxes);
    out.set(drag.id, { ...b, x: b.x + drag.dx, y: b.y + drag.dy });
    return out;
  }, [boxes, drag]);
  const bind = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (!onDrop || e.button !== 0) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      start.current = { id, x: e.clientX, y: e.clientY, moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (!s || s.id !== id) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.moved && Math.hypot(dx, dy) < 4) return;
      s.moved = true;
      setDrag({ id, dx: dx / zoom, dy: dy / zoom });
    },
    onPointerUp: () => {
      const s = start.current;
      start.current = null;
      if (s?.moved && drag) {
        const b = live.get(id);
        setDrag(null);
        if (b) onDrop?.(id, b);
      } else setDrag(null);
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      // A drag ends with a click on the same element: not a selection.
      if (drag) return;
      onSelect?.(nodeKey(id));
    },
    style: onDrop ? { cursor: drag?.id === id ? "grabbing" : "grab", touchAction: "none" as const } : undefined,
  });
  return { boxes: live, bind, dragging: drag?.id ?? null };
}

const toCells = (b: Box): [number, number] => [Math.round(b.x / VIEW_CELL), Math.round(b.y / VIEW_CELL)];

/** Edge lines with arrowheads, and their wide invisible hit paths. */
const clear = (onSelect?: (k: string | null) => void) => (e: React.MouseEvent) => {
  if (e.target === e.currentTarget) onSelect?.(null);
};

/* ---------------------------------------------------------------- Flow */

export function ModelDiagram({ doc, model, selected, onSelect, className, placed, onPlace, zoom }: DiagramProps & { model: ModelNode }) {
  const base = useMemo(() => layoutModel(model, placed), [model, placed]);
  const drag = useNodeDrag(base.boxes, onSelect, onPlace && ((id, b) => onPlace(id, toCells(b))), zoom);
  // Mid-drag, the references re-route around the moved table.
  const layout = useMemo(() => {
    if (drag.boxes === base.boxes || !drag.dragging) return base;
    const at = drag.boxes.get(drag.dragging)!;
    return layoutModel(model, new Map([...(placed ?? new Map()), [drag.dragging, [at.x / VIEW_CELL, at.y / VIEW_CELL] as const]]));
  }, [base, drag.boxes, drag.dragging, model, placed]);
  const on = model.on ? findComponent(doc, model.on) : undefined;
  const crow = (p: { x: number; y: number; dir: 1 | -1 }) =>
    `M${p.x} ${p.y - 6} L${p.x + p.dir * 10} ${p.y} L${p.x} ${p.y + 6} M${p.x + p.dir * 12} ${p.y - 6} V${p.y + 6}`;
  const bar = (p: { x: number; y: number; dir: 1 | -1 }) => `M${p.x + p.dir * 6} ${p.y - 6} V${p.y + 6} M${p.x + p.dir * 10} ${p.y - 6} V${p.y + 6}`;
  return (
    <div className={cx("relative select-none", className)} style={{ width: layout.width, height: layout.height }} onClick={clear(onSelect)}>
      <svg width={layout.width} height={layout.height} className="absolute inset-0" role="img" aria-label={`Data model: ${model.name ?? model.id}`} onClick={clear(onSelect)}>
        {layout.refs.map((r) => {
          const lit = selected === nodeKey(r.entity);
          const style = { fill: "none", stroke: lit ? "var(--accent)" : "var(--edge-strong)", strokeWidth: lit ? 2 : 1.4 };
          return (
            <g key={`${r.entity}.${r.field}`}>
              <path d={r.d} style={style} />
              <path d={crow(r.many)} style={style} />
              <path d={bar(r.one)} style={style} />
            </g>
          );
        })}
      </svg>
      {model.on && (
        <div className="absolute left-8 top-2 flex items-center gap-1.5 text-xs text-ink-3">
          Model of
          {on && <Glyph tag={on.type} color={resolveColor(on.color)} icon={on.icon} size={14} />}
          <span className={on ? "text-ink-2" : "text-danger"}>{on?.name ?? model.on.join(".")}</span>
        </div>
      )}
      {model.entities.map((e) => {
        const b = layout.boxes.get(e.id)!;
        const sel = selected === nodeKey(e.id);
        const bound = drag.bind(e.id);
        return (
          <button
            key={e.id}
            type="button"
            {...bound}
            className={cx(
              "absolute flex flex-col overflow-hidden rounded-xl border bg-surface text-left shadow-md",
              sel ? "border-accent ring-1 ring-accent" : "border-line-2",
            )}
            style={{ ...bound.style, left: b.x, top: b.y, width: b.w, height: b.h }}
          >
            <span className="flex shrink-0 items-center gap-2 border-b border-line bg-surface-2 px-3 text-sm font-semibold text-ink" style={{ height: ENTITY_HEAD }}>
              <span className="truncate">{e.name ?? e.id}</span>
              {e.name !== undefined && <span className="ml-auto text-xs font-normal text-ink-3">{e.id}</span>}
            </span>
            {e.fields.length === 0 ? (
              <span className="px-3 text-xs text-ink-3" style={{ lineHeight: `${FIELD_ROW}px` }}>No fields</span>
            ) : (
              e.fields.map((f) => (
                <span key={f.name} className="flex items-center gap-2 px-3 text-xs" style={{ height: FIELD_ROW }}>
                  <span className={cx("min-w-0 truncate", f.pk ? "font-semibold text-ink" : "text-ink")}>
                    {f.name}
                    {f.optional && <span className="text-ink-3">?</span>}
                  </span>
                  {f.pk && <span className="rounded-md bg-accent-soft px-1.5 text-xs font-medium text-accent">PK</span>}
                  {f.ref && <span className="rounded-md bg-surface-3 px-1.5 text-xs text-ink-2">FK</span>}
                  {f.unique && !f.pk && <span className="rounded-md bg-surface-3 px-1.5 text-xs text-ink-2">UQ</span>}
                  <span className="ml-auto shrink-0 text-ink-3">{f.type}</span>
                </span>
              ))
            )}
          </button>
        );
      })}
    </div>
  );
}
